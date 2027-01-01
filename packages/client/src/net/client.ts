import { PROTOCOL_VERSION, emptyInput } from '@starbuds/shared';
import type {
  ClientMessage, CouchMessage, GameEvent, LevelData, PlayerInput, PlayerSnap, Profile, RoomState, ServerMessage, Snapshot
} from '@starbuds/shared';

import type { ConnectionStatus, NetClient, RenderFrame } from '../contracts';
import { ServerClock, TICK_MS } from './clock';
import { openSocket, openWorker, type Link, type LinkEvents } from './links';
import { Predictor } from './predictor';
import { Timeline } from './timeline';

type Control = Exclude<ServerMessage, { type: 'snapshot' }>;
type Plain = Exclude<ClientMessage, { type: 'couch' }>;
interface Guest {
  id: number;
  predictor: Predictor;
  latched: PlayerInput;
}
type Target = { solo: true } | { solo: false; room: string | null };

const CONNECT_TIMEOUT_MS = 9_000;
/** Matches the server, which keeps a seat for 60 s. */
const GIVE_UP_MS = 58_000;
/** Longer than any wait between two attempts, so the page must have been suspended. */
const ASLEEP_MS = 15_000;
/** The server sends something at least every latency echo; this much silence means the line is dead. */
const SILENCE_MS = 7_000;
/** The world itself moves 15 times a second. After this long without it a fresh line is quicker than waiting for the old one. */
const WORLD_SILENCE_MS = 4_000;
/** Longer between two frames than any hitch: the page was hidden, and what arrived meanwhile says nothing about the line. */
const AWAY_MS = 1_000;
const LATENCY_EVERY_MS = 1_000;
const MAX_STEPS_PER_UPDATE = 5;
const SEAT_KEY = 'starbuds.seat';

/** Survives a page reload but not the tab, so F5 mid-run puts you back in your own shoes. */
const seatStore = {
  load(): { room: string; token: string } | null {
    try {
      return JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? 'null') as { room: string; token: string } | null;
    } catch {
      return null;
    }
  },
  save(seat: { room: string; token: string } | null): void {
    try {
      if (seat) sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
      else sessionStorage.removeItem(SEAT_KEY);
    } catch {
      // Private browsing: reconnects within the page still work.
    }
  }
};

function latch(l: PlayerInput, input: PlayerInput): void {
  l.mx = input.mx;
  l.my = input.my;
  l.ax = input.ax;
  l.ay = input.ay;
  l.primary ||= input.primary;
  l.secondary ||= input.secondary;
  l.dash ||= input.dash;
  l.ultimate ||= input.ultimate;
}

function release(l: PlayerInput, input: PlayerInput): void {
  l.primary = input.primary;
  l.secondary = input.secondary;
  l.dash = input.dash;
  l.ultimate = input.ultimate;
}

export class GameClient implements NetClient {
  status: ConnectionStatus = 'idle';
  readonly stats = { pingMs: 0, kbps: 0, snapshotHz: 0, quietMs: 0 };
  readonly predictor = new Predictor();
  /** Everyone else at this computer, in the order they sat down, which is the order the sim moves them in. */
  private guests: Guest[] = [];
  private readonly clock = new ServerClock();
  private readonly timeline = new Timeline();
  private readonly messageListeners = new Set<(message: Control) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();

  private link: Link | null = null;
  private target: Target | null = null;
  private name = '';
  private profile: Profile | null = null;
  private token: string | null = null;
  private localId = 0;
  guestIds: readonly number[] = [];
  private crew: number[] = [];
  private readonly guestListeners = new Set<(message: CouchMessage, id: number) => void>();
  private room: RoomState | null = null;
  private level: LevelData | null = null;
  private settleJoin: { resolve(): void; reject(error: Error): void } | null = null;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private lostAt = 0;
  private lastTry = 0;
  private attempts = 0;

  private seq = 0;
  private acc = 0;
  private lastUpdate = 0;
  private lastHeard = 0;
  private lastWorld = 0;
  private lastFrame = 0;
  private lastLatency = 0;
  /** Smoothed frame time in ticks; how much solo rendering trails so the worker's answer is always in time. */
  private frameTicks = 0.5;
  /** Solo: world tick minus input seq. */
  private tickOffset = 0;
  private latched: PlayerInput = emptyInput();
  private readonly out: RenderFrame & { ready: boolean } = { snapshot: null as unknown as Snapshot, localId: 0, guestIds: [], crew: [], ready: false };
  private ownEvents: GameEvent[] = [];
  private meter = { since: 0, bytes: 0, snapshots: 0 };

  constructor(private readonly serverUrl: () => string) {}

  /* ----- Joining and leaving ----- */

  startSolo(name: string, profile: Profile): Promise<void> {
    return this.begin({ solo: true }, name, profile, null);
  }

  joinOnline(name: string, room: string | null, profile: Profile): Promise<void> {
    const seat = seatStore.load();
    const token = room && seat?.room === room ? seat.token : null;
    return this.begin({ solo: false, room }, name, profile, token);
  }

  private begin(target: Target, name: string, profile: Profile, token: string | null): Promise<void> {
    this.leave();
    this.target = target;
    this.name = name;
    this.profile = profile;
    this.token = token;
    this.setStatus('connecting');
    return new Promise((resolve, reject) => {
      this.settleJoin = { resolve, reject };
      this.after(CONNECT_TIMEOUT_MS, () => {
        if (this.settleJoin) this.fail('The server did not answer. Solo play still works.');
      });
      this.connect();
    });
  }

  /* ----- More players at this computer ----- */

  addGuest(name: string, profile: Profile): void {
    if (this.room?.phase === 'playing') return;
    this.link?.send({ type: 'couch', message: { type: 'hello', protocol: PROTOCOL_VERSION, name, room: null, profile, token: null } });
  }

  dropGuest(id: number): void {
    if (!this.guest(id)) return;
    this.link?.send({ type: 'couch', id, message: null });
    this.seatGuests(this.guests.filter((g) => g.id !== id));
  }

  sendGuest(id: number, message: Plain): void {
    if (this.guest(id)) this.link?.send({ type: 'couch', id, message });
  }

  private guest(id: number): Guest | undefined {
    return this.guests.find((g) => g.id === id);
  }

  private seatGuests(guests: Guest[]): void {
    this.guests = guests;
    this.guestIds = guests.map((g) => g.id);
  }

  onGuest(listener: (message: CouchMessage, id: number) => void): () => void {
    this.guestListeners.add(listener);
    return () => this.guestListeners.delete(listener);
  }

  private fromGuest(message: CouchMessage, id: number): void {
    if (message.type === 'welcome') {
      if (!this.guest(id)) this.seatGuests([...this.guests, { id, predictor: new Predictor(), latched: emptyInput() }]);
      if (this.room) this.applyRoom(this.room);
    }
    for (const listener of this.guestListeners) listener(message, id);
  }

  private get locals(): number[] {
    return [this.localId, ...this.guestIds];
  }

  /** The others whose shared screen holds player `id` back, as far as we can tell right now. */
  private matesOf(id: number): Array<{ x: number; y: number }> {
    const { room } = this;
    const newest = this.timeline.latest;
    if (!room || !newest || (!room.together && this.guests.length === 0)) return [];
    const out: Array<{ x: number; y: number }> = [];
    for (const p of newest.players) {
      if (p.id === id || p.status === 'dead') continue;
      const here = p.id === this.localId ? this.predictor : this.guest(p.id)?.predictor;
      if (here) out.push(here.position ?? p);
      else if (room.together && room.players.some((r) => r.id === p.id && r.connected)) out.push(p);
    }
    return out;
  }

  leave(): void {
    const wasUp = this.status !== 'idle' && this.status !== 'closed';
    this.shut(true);
    this.settleJoin?.reject(new Error('Cancelled.'));
    this.settleJoin = null;
    if (wasUp) seatStore.save(null);
    this.setStatus('idle');
  }

  private shut(leave: boolean): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.link?.close(leave);
    this.link = null;
    this.target = null;
    this.token = null;
    this.room = null;
    this.localId = 0;
    this.seatGuests([]);
    this.resetRun();
  }

  private connect(): void {
    const { target } = this;
    if (!target) return;
    const events: LinkEvents = {
      open: () => this.link?.send({
        type: 'hello', protocol: PROTOCOL_VERSION, name: this.name, room: target.solo ? null : target.room,
        profile: this.profile as Profile, token: this.token
      }),
      message: (message) => this.receive(message),
      traffic: (bytes) => (this.meter.bytes += bytes),
      lost: () => this.lost()
    };
    this.lastHeard = performance.now();
    try {
      this.link = target.solo ? openWorker(events) : openSocket(this.serverUrl(), events);
    } catch {
      this.link = null;
      this.lost();
    }
  }

  private lost(): void {
    this.link = null;
    const now = performance.now();
    if (this.settleJoin) {
      this.fail('Could not reach the server. Solo play still works.');
      return;
    }
    if (!this.token || !this.target || this.target.solo) {
      this.end();
      return;
    }
    if (this.status !== 'reconnecting') {
      this.lostAt = now;
      this.attempts = 0;
      this.setStatus('reconnecting');
    }
    // A phone in a pocket stops the clock on our side. Only time spent trying counts as trying.
    if (now - this.lastTry > ASLEEP_MS) this.lostAt = now;
    this.lastTry = now;
    if (now - this.lostAt > GIVE_UP_MS) {
      this.end();
      return;
    }
    const wait = Math.min(4000, 300 * 2 ** this.attempts) * (0.8 + Math.random() * 0.4);
    this.attempts += 1;
    this.after(wait, () => {
      this.connect();
      const attempt = this.link;
      // A socket can hang half-open for minutes; do not wait for the browser to notice.
      this.after(6000, () => {
        if (this.status !== 'reconnecting' || this.link !== attempt || !attempt) return;
        attempt.close(false);
        this.lost();
      });
    });
  }

  private fail(message: string): void {
    const join = this.settleJoin;
    this.settleJoin = null;
    this.shut(false);
    this.setStatus('closed');
    join?.reject(new Error(message));
  }

  private end(): void {
    this.shut(false);
    seatStore.save(null);
    this.setStatus('closed');
  }

  private after(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers = this.timers.filter((t) => t !== timer);
      run();
    }, ms);
    this.timers.push(timer);
  }

  /* ----- Receiving ----- */

  private receive(message: ServerMessage): void {
    this.lastHeard = performance.now();
    switch (message.type) {
      case 'snapshot':
        this.onSnapshot(message.snapshot);
        return;
      case 'latency': {
        const ping = Math.max(0, performance.now() - message.time);
        this.stats.pingMs = this.stats.pingMs ? this.stats.pingMs + (ping - this.stats.pingMs) * 0.25 : ping;
        break;
      }
      case 'welcome':
        this.token = message.token;
        this.localId = message.playerId;
        this.profile = message.profile;
        if (this.target && !this.target.solo) {
          this.target.room = message.room.code;
          seatStore.save({ room: message.room.code, token: message.token });
        }
        this.resetRun();
        this.applyRoom(message.room);
        this.checkGuests(message.room);
        this.setStatus('online');
        break;
      case 'room':
        this.applyRoom(message.room);
        break;
      case 'profile':
        this.profile = message.profile;
        break;
      case 'level':
        this.level = message.level;
        this.timeline.clear(true);
        this.clock.reset();
        this.predictor.reset();
        for (const g of this.guests) g.predictor.reset();
        break;
      case 'error':
        if (message.code === 'invalid') break;
        if (this.settleJoin) {
          this.fail(message.message);
          return;
        }
        this.emit(message);
        this.end();
        return;
      case 'couch':
        this.fromGuest(message.message, message.id);
        return;
      case 'draft':
        break;
    }
    this.emit(message);
    if (message.type === 'welcome') {
      this.settleJoin?.resolve();
      this.settleJoin = null;
    }
  }

  /** After a long drop the room may have given our seats away: we get a new one, guests have to be added again. */
  private checkGuests(room: RoomState): void {
    const gone = this.guestIds.filter((id) => !room.players.some((p) => p.id === id && p.couch === this.localId));
    if (gone.length === 0) return;
    this.seatGuests(this.guests.filter((g) => !gone.includes(g.id)));
    const message = gone.length > 1 ? 'The others here lost their seats. Add them again from the lobby.' : 'A player here lost their seat. Add them again from the lobby.';
    // Everybody is let go; one line about it is enough.
    gone.forEach((id, i) => this.fromGuest({ type: 'error', code: 'kicked', message: i === 0 ? message : '' }, id));
  }

  private applyRoom(room: RoomState): void {
    const wasPlaying = this.room?.phase === 'playing';
    this.room = room;
    this.crew = room.together ? room.players.filter((p) => p.connected).map((p) => p.id) : this.locals;
    const me = room.players.find((p) => p.id === this.localId);
    if (me) this.predictor.setClass(me.classId);
    for (const g of this.guests) {
      const guest = room.players.find((p) => p.id === g.id);
      if (guest) g.predictor.setClass(guest.classId);
    }
    if ((room.phase === 'playing') !== wasPlaying) this.resetRun();
  }

  private resetRun(): void {
    this.lastWorld = performance.now();
    this.timeline.clear(false);
    this.clock.reset();
    this.predictor.reset();
    for (const g of this.guests) {
      g.predictor.reset();
      g.latched = emptyInput();
    }
    this.ownEvents = [];
    this.level = null;
    this.seq = 0;
    this.acc = 0;
    this.latched = emptyInput();
    this.out.ready = false;
  }

  private onSnapshot(s: Snapshot): void {
    if (!this.level) return;
    const now = performance.now();
    this.lastWorld = now;
    this.meter.snapshots += 1;
    this.clock.arrived(s.tick, now);
    const me = s.players.find((p) => p.id === this.localId);
    if (me) {
      this.tickOffset = s.tick - me.ack;
      this.predictor.correct(this.level, me, s.paused);
    }
    for (const g of this.guests) {
      const guest = s.players.find((p) => p.id === g.id);
      if (guest) g.predictor.correct(this.level, guest, s.paused);
    }
    this.timeline.push(s, this.locals, (e) => e.type === 'cast' && this.predictorOf(e.player)?.confirms(e.ability) === true);
  }

  private predictorOf(id: number): Predictor | undefined {
    return id === this.localId ? this.predictor : this.guest(id)?.predictor;
  }

  /* ----- Every animation frame ----- */

  update(input: PlayerInput, nowMs: number, guests?: ReadonlyMap<number, PlayerInput>): void {
    const dt = Math.max(0, Math.min(250, nowMs - this.lastUpdate));
    this.lastUpdate = nowMs;
    this.frameTicks += (Math.min(1, dt / TICK_MS) - this.frameTicks) * 0.1;
    this.predictor.settle(dt);
    for (const g of this.guests) g.predictor.settle(dt);
    this.keepAlive();
    this.measure(nowMs);
    if (this.room?.phase !== 'playing' || !this.link || this.status !== 'online') return;

    // Taps shorter than a tick still count; sticks and aim use the latest value.
    const l = this.latched;
    const here = this.guests.flatMap((guest) => {
      const fresh = guests?.get(guest.id);
      return fresh ? [{ guest, fresh }] : [];
    });
    latch(l, input);
    for (const { guest, fresh } of here) latch(guest.latched, fresh);

    this.acc += dt;
    for (let steps = 0; this.acc >= TICK_MS; steps += 1) {
      if (steps === MAX_STEPS_PER_UPDATE) {
        this.acc %= TICK_MS;
        break;
      }
      this.acc -= TICK_MS;
      this.seq += 1;
      const sent: PlayerInput = { ...l, seq: this.seq };
      // The host's input is what makes the worker step, so everybody else's has to be there already.
      const theirs = here.map(({ guest }) => ({ guest, sent: { ...guest.latched, seq: this.seq } }));
      for (const { guest, sent: input } of theirs) this.sendGuest(guest.id, { type: 'input', input });
      this.link.send({ type: 'input', input: sent });
      // The same order as in the sim, so that both ends agree who was held back by whom.
      this.foresee(this.predictor, this.localId, sent);
      for (const { guest, sent: input } of theirs) this.foresee(guest.predictor, guest.id, input);
      release(l, input);
      for (const { guest, fresh } of here) release(guest.latched, fresh);
    }
  }

  private foresee(predictor: Predictor, id: number, input: PlayerInput): void {
    predictor.mates = this.matesOf(id);
    for (const c of predictor.step(this.level, input)) {
      this.ownEvents.push({ type: 'cast', player: id, ability: c.ability, combo: c.combo });
    }
  }

  frame(nowMs: number): RenderFrame | null {
    if (this.room?.phase !== 'playing') return null;
    const { out } = this;
    if (!this.level || !this.timeline.latest) return out.ready ? out : null;
    const alpha = Math.min(1, this.acc / TICK_MS);
    let render: number;
    let present: number;
    let impact: number;
    if (this.target?.solo) {
      present = Math.min(this.tickOffset + this.seq - 1 + alpha, this.timeline.latest.tick + 1);
      render = Math.max(this.clock.renderTick, present - this.frameTicks);
      impact = present;
      this.clock.renderTick = render;
    } else {
      render = this.clock.advance(nowMs);
      present = this.clock.present(nowMs);
      impact = present + Math.min(6, this.stats.pingMs / TICK_MS);
    }
    const snapshot = this.timeline.build({ render, present, impact }, this.locals, (p: PlayerSnap) => {
      const guest = this.guest(p.id);
      const { ax, ay } = guest?.latched ?? this.latched;
      (guest?.predictor ?? this.predictor).apply(p, alpha, this.seq, ax, ay);
    });
    if (!snapshot) return null;
    out.snapshot = snapshot;
    out.localId = this.localId;
    out.guestIds = this.guestIds;
    out.crew = this.crew;
    out.ready = true;
    return out;
  }

  takeEvents(): GameEvent[] {
    const events = this.timeline.takeEvents(this.clock.renderTick);
    if (this.ownEvents.length === 0) return events;
    const all = [...this.ownEvents, ...events];
    this.ownEvents = [];
    return all;
  }

  /* ----- Plumbing ----- */

  send(message: Plain): void {
    this.link?.send(message);
  }

  onMessage(listener: (message: Control) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private emit(message: Control): void {
    for (const listener of this.messageListeners) listener(message);
  }

  private setStatus(status: ConnectionStatus): void {
    if (status === this.status) return;
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }

  private keepAlive(): void {
    const now = performance.now();
    if (now - this.lastFrame > AWAY_MS) this.lastWorld = now;
    this.lastFrame = now;
    this.stats.quietMs = 0;
    if (!this.link || this.target?.solo !== false || this.status !== 'online') return;
    if (this.room?.phase === 'playing') this.stats.quietMs = now - this.lastWorld;
    if (now - this.lastLatency > LATENCY_EVERY_MS) {
      // Coming back from a hidden tab: ask first, judge the silence later.
      if (now - this.lastLatency > SILENCE_MS / 2) this.lastHeard = now;
      this.lastLatency = now;
      this.link.send({ type: 'latency', time: now });
    }
    if (now - this.lastHeard > SILENCE_MS || this.stats.quietMs > WORLD_SILENCE_MS) {
      this.link.close(false);
      this.lost();
    }
  }

  private measure(nowMs: number): void {
    const { meter } = this;
    const seconds = (nowMs - meter.since) / 1000;
    if (seconds < 1) return;
    this.stats.kbps = meter.bytes / 1000 / seconds;
    this.stats.snapshotHz = meter.snapshots / seconds;
    this.meter = { since: nowMs, bytes: 0, snapshots: 0 };
  }
}
