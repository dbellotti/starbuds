import { TICK_DT, clamp } from '@starbuds/shared';
import type {
  EnemySnap, GameEvent, OrbitalSnap, PickupSnap, PlayerSnap, ProjectileSnap, Snapshot, ZoneSnap
} from '@starbuds/shared';

/** Everything the view needs besides the snapshots themselves. All times are in server ticks. */
export interface ViewTimes {
  /** Remote things are drawn here, in the recent past. */
  render: number;
  /** Newest moment we can vouch for. The local player's own creations live here. */
  present: number;
  /** When the server will apply what the player is doing right now. Threats are drawn here, so what you see is what hits you. */
  impact: number;
}

interface Frame {
  s: Snapshot;
  enemies: Map<number, EnemySnap>;
  players: Map<number, PlayerSnap>;
  projectiles: Map<number, ProjectileSnap>;
  zones: Map<number, ZoneSnap>;
  orbitals: Map<number, OrbitalSnap>;
  pickups: Map<number, PickupSnap>;
}
const index = <T extends { id: number }>(items: T[]): Map<number, T> => new Map(items.map((i) => [i.id, i]));

const KEEP = 40;
const MAX_PENDING = 1500;
/** Units per tick no legitimate movement reaches: a blink. */
const BLINK = 30;
/** Hostile shots ease from where their thrower is drawn to where they really are over this many ticks. */
const EASE_TICKS = 8;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
function mixAngle(a: number, b: number, t: number): number {
  const d = b - a;
  return a + (d - Math.PI * 2 * Math.round(d / (Math.PI * 2))) * t;
}

/** Growable list of reusable objects, so that drawing a frame allocates nothing once warm. */
class Pool<T extends object> {
  private readonly store: T[] = [];
  constructor(readonly out: T[]) {}

  begin(): void {
    this.out.length = 0;
  }
  add(from: T): T {
    const i = this.out.length;
    const item = this.store[i] ?? (this.store[i] = { ...from });
    Object.assign(item, from);
    this.out.push(item);
    return item;
  }
}

/** Buffers snapshots and events, and builds the interpolated world for any moment. */
export class Timeline {
  private frames: Frame[] = [];
  private pending: Array<{ tick: number; events: GameEvent[] }> = [];
  private due: GameEvent[] = [];
  /** Enemies the local player has already seen die, still present in older snapshots. */
  private readonly slain = new Set<number>();
  private readonly firstDrawn = new Map<number, number>();
  private readonly view: Snapshot = {
    tick: 0, paused: false,
    stage: { index: 0, phase: 'intro', timer: 0, threat: 0, shards: [], rift: null, bossId: 0 },
    players: [], enemies: [], projectiles: [], zones: [], orbitals: [], pickups: [], events: []
  };
  private readonly players = new Pool(this.view.players);
  private readonly enemies = new Pool(this.view.enemies);
  private readonly projectiles = new Pool(this.view.projectiles);
  private readonly zones = new Pool(this.view.zones);
  private readonly orbitals = new Pool(this.view.orbitals);
  private readonly pickups = new Pool(this.view.pickups);

  get latest(): Snapshot | null {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1].s : null;
  }

  /** New level: entities start over. Events that already happened still deserve to be heard. */
  clear(keepEvents: boolean): void {
    this.frames = [];
    if (keepEvents) for (const p of this.pending) this.due.push(...p.events);
    else this.due = [];
    this.pending = [];
    this.slain.clear();
    this.firstDrawn.clear();
  }

  /**
   * `isEcho` filters out casts by the players here that were already shown. What they did or felt is
   * released at once; the rest of the world waits for its moment on the timeline.
   */
  push(s: Snapshot, locals: readonly number[], isEcho: (e: GameEvent) => boolean): void {
    const last = this.latest;
    if (last && s.tick < last.tick) this.clear(true);
    this.frames.push({
      s, enemies: index(s.enemies), players: index(s.players), projectiles: index(s.projectiles),
      zones: index(s.zones), orbitals: index(s.orbitals), pickups: index(s.pickups)
    });
    if (this.frames.length > KEEP) this.frames.shift();
    const later: GameEvent[] = [];
    s.events.forEach((e, i) => {
      if (isEcho(e)) return;
      if (!isOwn(e, locals)) {
        later.push(e);
        return;
      }
      this.due.push(e);
      if (e.type === 'kill') this.markSlain(s.events, i, e.x, e.y);
    });
    if (later.length > 0) this.pending.push({ tick: s.tick, events: later });
    // A hidden tab receives but never draws. Forget sparks nobody saw.
    let waiting = this.due.length;
    for (const p of this.pending) waiting += p.events.length;
    if (waiting > MAX_PENDING) {
      this.due = [];
      this.pending = [];
    }
  }

  /** A kill event has no target id, but the hit that caused it sits just before it at the same spot. */
  private markSlain(events: GameEvent[], at: number, x: number, y: number): void {
    for (let i = at - 1; i >= 0; i -= 1) {
      const e = events[i];
      if (e.type === 'hit' && e.x === x && e.y === y) {
        if (!this.latest?.enemies.some((n) => n.id === e.target)) this.slain.add(e.target);
        return;
      }
    }
  }

  takeEvents(render: number): GameEvent[] {
    while (this.pending.length > 0 && this.pending[0].tick <= render) this.due.push(...(this.pending.shift()?.events ?? []));
    const out = this.due;
    this.due = [];
    return out;
  }

  /** The view is reused by the next call. Null before the first snapshot. `local` fills in a predicted player. */
  build(times: ViewTimes, locals: readonly number[], local: (out: PlayerSnap) => void): Snapshot | null {
    const { frames, view } = this;
    if (frames.length === 0) return null;
    let i = frames.length - 1;
    while (i > 0 && frames[i].s.tick > times.render) i -= 1;
    // Everything older than the pair in use is finished with.
    if (i > 0) {
      frames.splice(0, i);
      i = 0;
    }
    const a = frames[0];
    const b = frames[1] ?? a;
    const newest = frames[frames.length - 1];
    const gap = Math.max(1, b.s.tick - a.s.tick);
    const t = a === b ? 0 : clamp((times.render - a.s.tick) / gap, 0, 1);
    const since = b.s.paused || a.s.paused ? 0 : clamp(times.render - a.s.tick, 0, gap) * TICK_DT;

    view.tick = a.s.tick;
    view.paused = newest.s.paused;
    view.stage = newest.s.stage;

    this.players.begin();
    for (const p of newest.s.players) {
      const out = this.players.add(p);
      if (locals.includes(p.id)) {
        local(out);
        continue;
      }
      const from = a.players.get(p.id);
      const to = b.players.get(p.id);
      if (!from || !to) continue;
      Object.assign(out, from);
      this.glide(out, from, to, t, gap);
      out.aim = mixAngle(from.aim, to.aim, t);
      out.actionT = from.actionT + since;
    }

    this.enemies.begin();
    for (const e of a.s.enemies) {
      if (this.slain.has(e.id) && !newest.enemies.has(e.id)) continue;
      const out = this.enemies.add(e);
      const to = b.enemies.get(e.id);
      out.actionT = e.actionT + since;
      if (!to) continue;
      this.glide(out, e, to, t, gap);
      out.aim = mixAngle(e.aim, to.aim, t);
    }

    this.buildProjectiles(a, newest, times, locals);
    this.buildZones(a, b, newest, t, since, times, locals);

    // Things that hang on a predicted player must hang on where they are drawn.
    const shift = locals.map((id) => {
      const me = view.players.find((p) => p.id === id);
      const from = a.players.get(id);
      const to = b.players.get(id);
      return me && from && to ? { id, x: me.x - mix(from.x, to.x, t), y: me.y - mix(from.y, to.y, t) } : { id, x: 0, y: 0 };
    });
    this.orbitals.begin();
    for (const o of a.s.orbitals) {
      const out = this.orbitals.add(o);
      const to = b.orbitals.get(o.id);
      if (to) this.glide(out, o, to, t, gap);
      for (const by of shift) {
        if (by.id !== o.owner) continue;
        out.x += by.x;
        out.y += by.y;
      }
    }

    this.pickups.begin();
    for (const p of a.s.pickups) {
      const out = this.pickups.add(p);
      const to = b.pickups.get(p.id);
      if (to) this.glide(out, p, to, t, gap);
    }
    return view;
  }

  private glide(out: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }, t: number, gap: number): void {
    if (Math.abs(b.x - a.x) + Math.abs(b.y - a.y) > BLINK * gap) return; // stays put, then appears there
    out.x = mix(a.x, b.x, t);
    out.y = mix(a.y, b.y, t);
  }

  private buildProjectiles(a: Frame, newest: Frame, times: ViewTimes, locals: readonly number[]): void {
    this.projectiles.begin();
    const { paused } = newest.s;
    for (const p of newest.s.projectiles) {
      const own = !p.hostile && locals.includes(p.owner);
      if (!own && !p.hostile) continue;
      let tick = own ? times.present : times.impact;
      if (!own) {
        let born = this.firstDrawn.get(p.id);
        if (born === undefined) this.firstDrawn.set(p.id, (born = times.render));
        tick = mix(times.render, tick, clamp((times.render - born) / EASE_TICKS, 0, 1));
      }
      this.placeShot(this.projectiles.add(p), p, paused ? newest.s.tick : tick);
    }
    for (const p of a.s.projectiles) {
      if (p.hostile || locals.includes(p.owner)) continue;
      this.placeShot(this.projectiles.add(p), p, times.render);
    }
    if (this.firstDrawn.size > 400) {
      for (const id of this.firstDrawn.keys()) if (!newest.projectiles.has(id)) this.firstDrawn.delete(id);
    }
  }

  /** Between two snapshots that know the shot: interpolate. Outside them: fly on along its velocity. */
  private placeShot(out: ProjectileSnap, p: ProjectileSnap, tick: number): void {
    const { frames } = this;
    let k = frames.length - 1;
    while (k > 0 && (frames[k].s.tick > tick || !frames[k].projectiles.has(p.id))) k -= 1;
    let from = frames[k].projectiles.get(p.id);
    let at = frames[k].s.tick;
    if (!from) {
      // Not born yet at `tick`: use the first snapshot that has it.
      while (!from && k < frames.length) {
        from = frames[k].projectiles.get(p.id);
        at = frames[k].s.tick;
        k += 1;
      }
      if (!from) return;
      Object.assign(out, from);
      return;
    }
    Object.assign(out, from);
    const next = frames[k + 1];
    const to = next?.projectiles.get(p.id);
    if (to && tick >= at) {
      const t = clamp((tick - at) / Math.max(1, next.s.tick - at), 0, 1);
      out.x = mix(from.x, to.x, t);
      out.y = mix(from.y, to.y, t);
      out.z = mix(from.z, to.z, t);
      return;
    }
    const ahead = clamp(tick - at, 0, 9);
    out.x = from.x + from.vx * ahead * TICK_DT;
    out.y = from.y + from.vy * ahead * TICK_DT;
    const before = k > 0 ? frames[k - 1] : undefined;
    const old = before?.projectiles.get(p.id);
    if (before && old) out.z = Math.max(0, from.z + ((from.z - old.z) / Math.max(1, at - before.s.tick)) * ahead);
  }

  private buildZones(a: Frame, b: Frame, newest: Frame, t: number, since: number, times: ViewTimes, locals: readonly number[]): void {
    this.zones.begin();
    const { paused } = newest.s;
    for (const z of newest.s.zones) {
      const own = !z.hostile && locals.includes(z.owner);
      if (!own && !z.hostile) continue;
      const out = this.zones.add(z);
      if (paused) continue;
      const ahead = clamp((own ? times.present : times.impact) - newest.s.tick, 0, 9);
      out.t = Math.min(z.t + ahead * TICK_DT, Math.max(z.t, z.life));
      const me = own ? this.view.players.find((p) => p.id === z.owner) : undefined;
      const server = newest.players.get(z.owner);
      if (me && server && Math.abs(z.x - server.x) + Math.abs(z.y - server.y) < 2) {
        out.x = me.x;
        out.y = me.y;
        continue;
      }
      // Sweeping beams and travelling storms carry on the way they were going.
      const k = this.frames.length - 2;
      const old = k >= 0 ? this.frames[k].zones.get(z.id) : undefined;
      if (!old) continue;
      const step = ahead / Math.max(1, newest.s.tick - this.frames[k].s.tick);
      if (Math.abs(z.x - old.x) + Math.abs(z.y - old.y) < BLINK * 2) {
        out.x += (z.x - old.x) * step;
        out.y += (z.y - old.y) * step;
      }
      out.angle = mixAngle(old.angle, z.angle, 1 + step);
      out.radius = Math.max(0, z.radius + (z.radius - old.radius) * step);
    }
    for (const z of a.s.zones) {
      if (z.hostile || locals.includes(z.owner)) continue;
      const out = this.zones.add(z);
      out.t = z.t + since;
      const to = b.zones.get(z.id);
      if (!to) continue;
      this.glide(out, z, to, t, Math.max(1, b.s.tick - a.s.tick));
      out.angle = mixAngle(z.angle, to.angle, t);
      out.radius = mix(z.radius, to.radius, t);
    }
  }
}

function isOwn(e: GameEvent, locals: readonly number[]): boolean {
  switch (e.type) {
    case 'hit':
    case 'kill':
      return locals.includes(e.source);
    case 'fx':
      return locals.includes(e.owner);
    case 'cast':
    case 'hurt':
    case 'heal':
    case 'pickup':
    case 'level-up':
    case 'card-taken':
    case 'downed':
    case 'revived':
    case 'died':
      return locals.includes(e.player);
    default:
      return false;
  }
}
