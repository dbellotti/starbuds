import { randomBytes, randomInt } from 'node:crypto';

import { TICK_RATE } from '@starbuds/shared';
import { Room } from '@starbuds/sim';

/** No vowels (no accidental words) and nothing that looks like something else. */
const LETTERS = 'BCDFGHJKMNPQRSTVWXZ';
const TICK_MS = 1000 / TICK_RATE;
/** After a stall, catch up a little and forgive the rest rather than spiralling. */
const MAX_CATCH_UP = 4;

export interface LoopStats {
  /** Work per loop pass across all rooms, exponentially smoothed, and the worst since last read. */
  tickMs: number;
  worstMs: number;
  /** Ticks given up after stalls. */
  dropped: number;
}

export class RoomHost {
  readonly stats: LoopStats = { tickMs: 0, worstMs: 0, dropped: 0 };
  private readonly rooms = new Map<string, Room>();
  private timer: NodeJS.Timeout | null = null;
  private due = 0;
  private lastSweep = 0;

  constructor(
    private readonly options: { maxRooms: number; seed: number | null; onBroken(room: Room): void }
  ) {}

  get size(): number {
    return this.rooms.size;
  }

  get playing(): number {
    let n = 0;
    for (const room of this.rooms.values()) if (room.active) n += 1;
    return n;
  }

  find(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  create(): Room | null {
    if (this.rooms.size >= this.options.maxRooms) {
      // Lobbies whose players all dropped are held for a while, but not at the price of turning people away.
      const deserted = [...this.rooms.values()].find((r) => r.connected === 0 && !r.world);
      if (!deserted) return null;
      this.rooms.delete(deserted.code);
    }
    let code: string;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    while (this.rooms.has(code));
    const room = new Room({
      code, solo: false,
      makeSeed: () => this.options.seed ?? randomInt(2 ** 31),
      makeToken: () => randomBytes(18).toString('base64url')
    });
    this.rooms.set(code, room);
    return room;
  }

  start(): void {
    this.due = performance.now() + TICK_MS;
    this.schedule();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.timer = setTimeout(() => this.pass(), Math.max(0, this.due - performance.now()));
  }

  private pass(): void {
    const start = performance.now();
    let steps = 0;
    // Due times advance by exact ticks, so timer lateness never adds up.
    while (start >= this.due - 1 && steps < MAX_CATCH_UP) {
      this.due += TICK_MS;
      steps += 1;
      for (const room of this.rooms.values()) if (room.active) this.tickRoom(room);
    }
    if (start >= this.due) {
      const lost = Math.ceil((start - this.due) / TICK_MS);
      this.stats.dropped += lost;
      this.due += lost * TICK_MS;
    }
    if (steps > 0) {
      const ms = (performance.now() - start) / steps;
      this.stats.tickMs += (ms - this.stats.tickMs) * 0.05;
      this.stats.worstMs = Math.max(this.stats.worstMs, ms);
    }
    if (start - this.lastSweep > 1000) {
      this.lastSweep = start;
      this.sweep();
    }
    this.schedule();
  }

  /** A bug in one run must not take the other rooms down with it. */
  private tickRoom(room: Room): void {
    try {
      room.tick(performance.now());
    } catch (error) {
      console.error(`[room ${room.code}] crashed`, error);
      this.rooms.delete(room.code);
      this.options.onBroken(room);
    }
  }

  private sweep(): void {
    for (const room of this.rooms.values()) {
      room.sweep(performance.now());
      if (room.empty) this.rooms.delete(room.code);
    }
  }
}
