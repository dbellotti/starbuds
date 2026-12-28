import {
  CLASS_IDS, MAX_NIGHT, MAX_PLAYERS, META_UPGRADES, SNAPSHOT_EVERY, xpForLevel
} from '@starbuds/shared';
import type {
  ClassId, ClientMessage, Draft, GameEvent, Profile, RoomPlayer, RoomState, RunSummary, ServerMessage, Snapshot
} from '@starbuds/shared';

import { InputQueue } from './inputQueue';
import { grantXp } from './players';
import { RateLimit, cleanName, cleanProfile, parseClientMessage } from './validate';
import { World } from './world';

/** One client's end of the wire. Messages must be serialised (or cloned) before `send` returns. */
export interface RoomLink {
  send(message: ServerMessage): void;
  /** False while the client cannot keep up: snapshots are skipped, their events are kept. */
  ready?(): boolean;
  /** The same player connected again elsewhere; this link gets nothing more. */
  replaced?(): void;
}

export interface RoomOptions {
  code: string;
  solo: boolean;
  /** Randomness and time come from outside so that this file stays deterministic and testable. */
  makeSeed(): number;
  makeToken(): string;
}

export type JoinResult =
  | { ok: true; playerId: number }
  | { ok: false; code: 'full'; message: string };

type Hello = Extract<ClientMessage, { type: 'hello' }>;

interface Seat {
  id: number;
  name: string;
  classId: ClassId;
  ready: boolean;
  token: string;
  profile: Profile;
  link: RoomLink | null;
  lostAt: number;
  /** Gone long enough that somebody present should be host instead. */
  lapsed: boolean;
  input: InputQueue;
  /** In the current run (as opposed to picking a class while friends play). */
  inRun: boolean;
  /** Shown to this player until they go back to the lobby. */
  summary: RunSummary | null;
  /** Not yet delivered. */
  events: GameEvent[];
  levelVersion: number;
  draft: Draft | null;
  inputLimit: RateLimit;
  commandLimit: RateLimit;
  pingLimit: RateLimit;
}

/** People on one keyboard and its controllers. */
const COUCH_SEATS = 2;
const RECLAIM_MS = 60_000;
/** Sending the invite from a phone puts the browser to sleep. The room has to outlast a chat about it. */
const FOUNDER_RECLAIM_MS = 10 * 60_000;
/** Someone whose wifi blinked is not worth killing. */
const LOST_SHIELD_MS = 10_000;
/** Let the last blow, or the last stand, play out before the summary. */
const OUTCOME_TICKS = 75;
const MAX_PENDING_EVENTS = 1500;

/**
 * Lobby, run and summary for one group of friends, or for one solo player. Used unchanged by the server and by
 * the solo worker. Owns the World; knows nothing about sockets, clocks or randomness.
 */
export class Room {
  readonly code: string;
  readonly solo: boolean;
  world: World | null = null;
  private seats: Seat[] = [];
  private hostId = 0;
  /** Whoever opened the room. They are host whenever they are here, until they leave on purpose. */
  private founder: string | null = null;
  private opened = false;
  private night = 1;
  private outcomeTicks = 0;

  constructor(private readonly options: RoomOptions) {
    this.code = options.code;
    this.solo = options.solo;
  }

  /* ----- Lifecycle ----- */

  /** Nobody here and nobody can come back: safe to drop. */
  get empty(): boolean {
    return this.seats.length === 0;
  }

  get connected(): number {
    return this.seats.filter((s) => s.link).length;
  }

  /** True when `tick` has work to do. A run nobody is watching is frozen, not simulated. */
  get active(): boolean {
    return this.world !== null && this.seats.some((s) => s.link && s.inRun);
  }

  join(link: RoomLink, hello: Hello): JoinResult {
    const known = hello.token ? this.seats.find((s) => s.token === hello.token) : undefined;
    const founding = !this.opened || (this.founder !== null && hello.token === this.founder);
    this.opened = true;
    let seat = known;
    if (!seat) {
      if (this.seats.length >= this.capacity) this.evictLost();
      if (this.seats.length >= this.capacity) return { ok: false, code: 'full', message: 'That room is full.' };
      seat = this.createSeat(hello);
      this.seats.push(seat);
    }
    const old = seat.link;
    seat.link = link;
    seat.lapsed = false;
    if (old && old !== link) old.replaced?.();
    if (!seat.inRun) seat.ready = false;
    seat.input.reset();
    seat.levelVersion = 0;
    seat.draft = null;
    seat.events = [];
    if (founding) {
      this.founder = seat.token;
      this.setHost(seat);
    } else this.migrateHost();
    this.toSeat(seat, {
      type: 'welcome', playerId: seat.id, token: seat.token, room: this.stateFor(seat), profile: seat.profile
    });
    this.broadcast(seat);
    return { ok: true, playerId: seat.id };
  }

  /** The socket closed. `left`: on purpose, so the seat is given up at once. */
  disconnect(playerId: number, link: RoomLink, left: boolean, now: number): void {
    const seat = this.seat(playerId);
    // A reconnect may already have replaced this link.
    if (!seat || seat.link !== link) return;
    seat.link = null;
    seat.lostAt = now;
    seat.input.reset();
    if (left) {
      if (seat.token === this.founder) this.founder = null;
      this.dropSeat(seat);
    }
    this.migrateHost();
    this.broadcast();
  }

  /** Call about once a second. Gives up seats nobody came back for. */
  sweep(now: number): void {
    const before = this.hostId;
    for (const s of this.seats) if (!s.link && now - s.lostAt > RECLAIM_MS) s.lapsed = true;
    const gone = this.seats.filter((s) => s.lapsed && (s.inRun || s.token !== this.founder || now - s.lostAt > FOUNDER_RECLAIM_MS));
    for (const seat of gone) this.dropSeat(seat);
    this.migrateHost();
    if (gone.length > 0 || this.hostId !== before) this.broadcast();
  }

  /* ----- Messages ----- */

  /** Accepts anything. Invalid, late, forbidden or too frequent messages are ignored. */
  receive(playerId: number, raw: unknown, now: number, from?: RoomLink): void {
    const seat = this.seat(playerId);
    // A replaced tab can still be talking while its socket closes.
    if (!seat?.link || (from && from !== seat.link)) return;
    const message = parseClientMessage(raw);
    if (!message) return;
    if (message.type === 'input') {
      if (seat.inRun && seat.inputLimit.take(now)) seat.input.push(message.input);
      return;
    }
    if (!seat.commandLimit.take(now)) return;
    this.handle(seat, message, now);
  }

  private handle(seat: Seat, message: ClientMessage, now: number): void {
    const { world } = this;
    const isHost = seat.id === this.hostId;
    switch (message.type) {
      case 'latency':
        this.toSeat(seat, message);
        return;
      case 'pick-class':
        if (seat.inRun) return;
        seat.classId = message.classId;
        break;
      case 'ready':
        if (seat.inRun) return;
        seat.ready = message.ready;
        if (message.ready) seat.summary = null;
        if (world && message.ready) this.dropIn(seat);
        break;
      case 'set-night':
        if (!isHost || world) return;
        this.night = Math.min(message.night, seat.profile.nightUnlocked);
        break;
      case 'start':
        if (world) {
          if (seat.inRun) return;
          this.dropIn(seat);
          break;
        }
        if (!isHost) return;
        if (!this.start(seat)) return;
        break;
      case 'draft-pick':
        world?.pickDraft(seat.id, message.draftId, message.index);
        this.syncDraft(seat);
        return;
      case 'draft-reroll':
        world?.rerollDraft(seat.id, message.draftId);
        this.syncDraft(seat);
        return;
      case 'ping-world':
        if (world && seat.inRun && seat.pingLimit.take(now)) {
          world.emit({ type: 'ping', player: seat.id, x: message.x, y: message.y });
        }
        return;
      case 'buy-meta':
        if (this.buy(seat, message.id)) this.toSeat(seat, { type: 'profile', profile: seat.profile });
        return;
      case 'back-to-lobby':
        if (!seat.summary) return;
        seat.summary = null;
        break;
      case 'abandon':
        if (!world || !seat.inRun) return;
        if (isHost) this.finish(world);
        else this.leaveRun(seat, world);
        break;
      case 'pause':
        if (world && this.solo) world.userPaused = message.paused;
        return;
      case 'hello':
        return;
    }
    this.broadcast();
  }

  /* ----- Simulation ----- */

  /** One simulation step, then snapshots to whoever is due one. */
  tick(now: number): void {
    const { world } = this;
    if (!world || !this.active) return;
    for (const seat of this.seats) {
      if (!seat.inRun) continue;
      world.setInput(seat.id, seat.input.next());
      if (!seat.link && now - seat.lostAt < LOST_SHIELD_MS) {
        const player = world.player(seat.id);
        if (player) player.iframes = Math.max(player.iframes, 0.1);
      }
      // The rift waits for everybody standing. Someone whose line is dead is carried in, or the others would sit there for a minute.
      if (!seat.link && world.stage.rift) {
        const player = world.player(seat.id);
        if (player) Object.assign(player, { x: world.stage.rift.x, y: world.stage.rift.y });
      }
    }
    world.step();

    const events = world.takeEvents();
    let builds = false;
    for (const e of events) if (e.type === 'card-taken') builds = true;
    for (const seat of this.seats) {
      if (!seat.link || !seat.inRun) continue;
      for (const e of events) seat.events.push(e);
      // Only a badly stalled client gets here; what it loses is old sparks.
      if (seat.events.length > MAX_PENDING_EVENTS) seat.events = shed(seat.events);
      this.syncDraft(seat);
    }
    if (builds) this.broadcast();
    if (this.solo || world.tick % SNAPSHOT_EVERY === 0) this.sendSnapshots(world);

    if (world.outcome) {
      this.outcomeTicks += 1;
      if (this.outcomeTicks >= OUTCOME_TICKS) {
        this.finish(world);
        this.broadcast();
      }
    }
  }

  private sendSnapshots(world: World): void {
    let shared: Snapshot | null = null;
    for (const seat of this.seats) {
      if (!seat.link || !seat.inRun) continue;
      if (seat.link.ready && !seat.link.ready()) continue;
      if (seat.levelVersion !== world.levelVersion) {
        seat.levelVersion = world.levelVersion;
        this.toSeat(seat, { type: 'level', level: world.level });
      }
      if (!shared) {
        shared = world.snapshot([]);
        // `stage` is the sim's own object; everything else in a snapshot is already a copy.
        shared.stage = {
          ...world.stage, shards: world.stage.shards.map((s) => ({ ...s })),
          rift: world.stage.rift && { ...world.stage.rift }
        };
      }
      const { events } = seat;
      seat.events = [];
      this.toSeat(seat, { type: 'snapshot', snapshot: { ...shared, events } });
    }
  }

  private syncDraft(seat: Seat): void {
    const draft = (seat.inRun && this.world?.drafts.get(seat.id)) || null;
    if (draft === seat.draft) return;
    seat.draft = draft;
    this.toSeat(seat, { type: 'draft', draft });
  }

  /* ----- Runs ----- */

  private start(host: Seat): boolean {
    const crew = this.seats.filter((s) => s.link);
    // Whoever shares the screen can see the button being pressed.
    const waiting = this.solo ? undefined : crew.find((s) => s !== host && !s.ready);
    if (waiting) {
      this.toSeat(host, { type: 'error', code: 'invalid', message: `Waiting for ${waiting.name} to be ready.` });
      return false;
    }
    this.night = Math.min(this.night, host.profile.nightUnlocked);
    this.world = new World({
      seed: this.options.makeSeed(), night: this.night, solo: this.solo,
      players: crew.map((s) => ({ id: s.id, name: s.name, classId: s.classId, ranks: { ...s.profile.ranks }, couch: this.solo && crew.length > 1 }))
    });
    this.outcomeTicks = 0;
    for (const seat of crew) this.enterRun(seat);
    return true;
  }

  private enterRun(seat: Seat): void {
    seat.inRun = true;
    seat.summary = null;
    seat.levelVersion = 0;
    seat.draft = null;
    seat.events = [];
    seat.input.reset();
  }

  /** A friend arrives mid-run: beside a living team mate, and near their level. */
  private dropIn(seat: Seat): void {
    const { world } = this;
    if (!world || world.outcome || seat.inRun) return;
    const mates = [...world.players];
    const player = world.addPlayer({
      id: seat.id, name: seat.name, classId: seat.classId, ranks: { ...seat.profile.ranks }
    });
    const mate = mates.find((p) => p.status === 'alive') ?? mates[0];
    if (mate) {
      player.x = mate.x;
      player.y = mate.y;
      const level = Math.floor(mates.reduce((sum, p) => sum + p.level, 0) / mates.length);
      let xp = 0;
      for (let l = player.level; l < level; l += 1) xp += xpForLevel(l);
      if (xp > 0) grantXp(world, player, Math.ceil(xp / player.stats.xpGain));
      player.hp = player.stats.maxHp;
    }
    player.iframes = 3;
    this.enterRun(seat);
  }

  private leaveRun(seat: Seat, world: World): void {
    const row = world.summary().players.find((p) => p.id === seat.id);
    if (row) seat.profile.stardust += row.stardust;
    this.toSeat(seat, { type: 'profile', profile: seat.profile });
    world.removePlayer(seat.id);
    seat.inRun = false;
    seat.ready = false;
    if (!this.seats.some((s) => s.inRun)) this.world = null;
    this.syncDraft(seat);
  }

  /** Ends the run for everyone: victory, defeat or abandoned. */
  private finish(world: World): void {
    const summary = world.summary();
    this.world = null;
    for (const seat of this.seats) {
      if (!seat.inRun) continue;
      seat.inRun = false;
      seat.ready = false;
      seat.summary = summary;
      this.payOut(seat, summary);
      this.syncDraft(seat);
    }
  }

  private payOut(seat: Seat, summary: RunSummary): void {
    const row = summary.players.find((p) => p.id === seat.id);
    const { profile } = seat;
    profile.runs += 1;
    if (row) {
      profile.stardust += row.stardust;
      profile.bestByClass[row.classId] = Math.max(profile.bestByClass[row.classId] ?? 0, row.level);
    }
    if (summary.victory) {
      profile.wins += 1;
      profile.nightUnlocked = Math.max(profile.nightUnlocked, Math.min(MAX_NIGHT, summary.night + 1));
    }
    this.toSeat(seat, { type: 'profile', profile });
  }

  private buy(seat: Seat, id: string): boolean {
    const def = META_UPGRADES[id];
    const rank = seat.profile.ranks[id] ?? 0;
    const cost = def?.costs[rank];
    if (cost === undefined || seat.profile.stardust < cost) return false;
    seat.profile.stardust -= cost;
    seat.profile.ranks[id] = rank + 1;
    return true;
  }

  /* ----- Seats ----- */

  private get capacity(): number {
    return this.solo ? COUCH_SEATS : MAX_PLAYERS;
  }

  private seat(id: number): Seat | undefined {
    return this.seats.find((s) => s.id === id);
  }

  private createSeat(hello: Hello): Seat {
    let id = 1;
    while (this.seats.some((s) => s.id === id)) id += 1;
    const taken = new Set(this.seats.map((s) => s.classId));
    return {
      id, name: cleanName(hello.name), classId: CLASS_IDS.find((c) => !taken.has(c)) ?? CLASS_IDS[0], ready: false,
      token: this.options.makeToken(), profile: cleanProfile(hello.profile), link: null, lostAt: 0, lapsed: false,
      input: new InputQueue(), inRun: false, summary: null, events: [], levelVersion: 0, draft: null,
      inputLimit: new RateLimit(90, 120), commandLimit: new RateLimit(15, 40), pingLimit: new RateLimit(2, 4)
    };
  }

  /** In the lobby a seat held for someone who dropped gives way to someone who is here. Never mid-run. */
  private evictLost(): void {
    const lost = this.seats.filter((s) => !s.link && !s.inRun && (s.lapsed || s.token !== this.founder)).sort((a, b) => a.lostAt - b.lostAt)[0];
    if (lost) this.dropSeat(lost);
  }

  private dropSeat(seat: Seat): void {
    this.seats = this.seats.filter((s) => s !== seat);
    if (!seat.inRun || !this.world) return;
    this.world.removePlayer(seat.id);
    if (!this.seats.some((s) => s.inRun)) this.world = null;
  }

  private setHost(seat: Seat): void {
    this.hostId = seat.id;
    if (!this.world) this.night = Math.min(this.night, seat.profile.nightUnlocked);
  }

  /** A host who drops out of the lobby for a moment is still the host. Mid-run somebody present has to be. */
  private migrateHost(): void {
    if (this.seats.some((s) => s.id === this.hostId && (s.link || (!this.world && !s.lapsed)))) return;
    const next = this.seats.find((s) => s.link && s.inRun) ?? this.seats.find((s) => s.link);
    if (next) this.setHost(next);
  }

  /* ----- Output ----- */

  /**
   * Room state as one player should see it. The phase is personal: friends can be mid-run while a newcomer is
   * still picking a class, and nobody is pulled out of the summary they are reading.
   */
  private stateFor(viewer: Seat): RoomState {
    return {
      code: this.code,
      phase: viewer.inRun ? 'playing' : viewer.summary ? 'summary' : 'lobby',
      solo: this.solo,
      night: this.night,
      summary: viewer.summary,
      players: this.seats.map((s): RoomPlayer => ({
        id: s.id, name: s.name, classId: s.classId, ready: s.ready || s.inRun, connected: s.link !== null,
        isHost: s.id === this.hostId, build: [...(this.world?.player(s.id)?.buildOrder ?? [])]
      }))
    };
  }

  private broadcast(except?: Seat): void {
    for (const seat of this.seats) {
      if (seat.link && seat !== except) this.toSeat(seat, { type: 'room', room: this.stateFor(seat) });
    }
  }

  private toSeat(seat: Seat, message: ServerMessage): void {
    seat.link?.send(message);
  }
}

/** Drops the oldest cosmetic half and keeps everything that changes what the player knows. */
function shed(events: GameEvent[]): GameEvent[] {
  const cosmetic = new Set<GameEvent['type']>(['hit', 'fx', 'kill', 'enemy-cast', 'cast', 'pickup', 'heal']);
  const half = events.length / 2;
  return events.filter((e, i) => i > half || !cosmetic.has(e.type));
}
