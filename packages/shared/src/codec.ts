import { ByteReader, ByteWriter, quantise } from './codecBytes';
import {
  ENEMY, KINDS, ORBITAL, PICKUP, PLAYER, POS, PROJECTILE, SHARD, STAGE, ZONE, enumIndex, enumValue, readList, writeList,
  type Origin, type Rec, type Schema
} from './codecSchema';
import { SKILL_NODES } from './content/classes';
import { MUTATIONS } from './content/mutations';
import type { GameEvent, Snapshot } from './protocol';

/*
 * Binary snapshots. An encoder/decoder pair shares a baseline (the last snapshot that was actually sent), and
 * each frame holds only what the decoder could not have guessed from it. Skipping frames for a slow client is
 * free: do not call `encode` and the baseline stays put. The channel must be ordered and reliable (WebSocket).
 */

const DELTA = 1;
const PAUSED = 2;
/** Insurance: a self-contained frame about every 20 s. */
const KEY_EVERY = 300;

type ListName = 'stage' | 'shards' | 'players' | 'enemies' | 'projectiles' | 'zones' | 'orbitals' | 'pickups';
type Baseline = Record<ListName, Rec[]> & { tick: number };
const emptyBase = (tick: number): Baseline => ({
  tick, stage: [], shards: [], players: [], enemies: [], projectiles: [], zones: [], orbitals: [], pickups: []
});

function pack<T>(schema: Schema<T>, items: readonly T[]): Rec[] {
  const recs = items.map((item) => schema.pack(item));
  recs.sort((a, b) => a[0] - b[0]);
  // Ids are unique by contract; a duplicate must still not desynchronise the lists.
  return recs.some((r, i) => i > 0 && r[0] === recs[i - 1][0])
    ? recs.filter((r, i) => i === 0 || r[0] !== recs[i - 1][0])
    : recs;
}

export class SnapshotEncoder {
  private base: Baseline | null = null;
  private sinceKey = 0;
  private readonly w = new ByteWriter();

  /** Make the next frame self-contained. */
  reset(): void {
    this.base = null;
  }

  /** Returns fresh bytes. Assumes they will be delivered. `origin`: roughly where the receiver is; saves bytes. */
  encode(s: Snapshot, origin: Origin = s.players[0] ?? { x: 0, y: 0 }): Uint8Array<ArrayBuffer> {
    const { w } = this;
    const prev = this.base;
    this.sinceKey += 1;
    const base = prev && s.tick >= prev.tick && this.sinceKey < KEY_EVERY ? prev : null;
    if (!base) this.sinceKey = 0;
    const from = base ?? emptyBase(s.tick);
    const dt = s.tick - from.tick;
    const o = { x: quantise(origin.x, 1), y: quantise(origin.y, 1) };

    w.reset();
    w.u8((base ? DELTA : 0) | (s.paused ? PAUSED : 0));
    w.uint(s.tick);
    if (base) w.uint(dt);
    w.int(o.x);
    w.int(o.y);
    const shards = s.stage.shards.map((shard, i) => {
      const rec = SHARD.pack(shard);
      rec[0] = i + 1;
      return rec;
    });
    this.base = {
      tick: s.tick,
      stage: writeList(w, STAGE, from.stage, pack(STAGE, [s.stage]), o, dt),
      shards: writeList(w, SHARD, from.shards, shards, o, dt),
      players: writeList(w, PLAYER, from.players, pack(PLAYER, s.players), o, dt),
      enemies: writeList(w, ENEMY, from.enemies, pack(ENEMY, s.enemies), o, dt),
      projectiles: writeList(w, PROJECTILE, from.projectiles, pack(PROJECTILE, s.projectiles), o, dt),
      zones: writeList(w, ZONE, from.zones, pack(ZONE, s.zones), o, dt),
      orbitals: writeList(w, ORBITAL, from.orbitals, pack(ORBITAL, s.orbitals), o, dt),
      pickups: writeList(w, PICKUP, from.pickups, pack(PICKUP, s.pickups), o, dt)
    };
    w.uint(s.events.length);
    for (const e of s.events) writeEvent(w, e, o);
    return w.finish();
  }
}

export class SnapshotDecoder {
  private base: Baseline | null = null;

  reset(): void {
    this.base = null;
  }

  /**
   * Returns null for a delta whose baseline we do not hold; the next self-contained frame recovers.
   * Throws RangeError on corrupt input and forgets the baseline.
   */
  decode(bytes: Uint8Array): Snapshot | null {
    const prev = this.base;
    this.base = null;
    const r = new ByteReader(bytes);
    const head = r.u8();
    const tick = r.uint();
    const dt = head & DELTA ? r.uint() : 0;
    const from = head & DELTA ? prev : emptyBase(tick);
    if (!from || from.tick !== tick - dt) return null;
    const o = { x: r.int(), y: r.int() };
    const base: Baseline = {
      tick,
      stage: readList(r, STAGE, from.stage, o, dt),
      shards: readList(r, SHARD, from.shards, o, dt),
      players: readList(r, PLAYER, from.players, o, dt),
      enemies: readList(r, ENEMY, from.enemies, o, dt),
      projectiles: readList(r, PROJECTILE, from.projectiles, o, dt),
      zones: readList(r, ZONE, from.zones, o, dt),
      orbitals: readList(r, ORBITAL, from.orbitals, o, dt),
      pickups: readList(r, PICKUP, from.pickups, o, dt)
    };
    if (!base.stage.length) throw new RangeError('snapshot without a stage');
    const events: GameEvent[] = [];
    for (let n = r.count(); n > 0; n -= 1) events.push(readEvent(r, o));
    this.base = base;
    return {
      tick,
      paused: (head & PAUSED) > 0,
      stage: { ...STAGE.unpack(base.stage[0]), shards: base.shards.map(SHARD.unpack) },
      players: base.players.map(PLAYER.unpack),
      enemies: base.enemies.map(ENEMY.unpack),
      projectiles: base.projectiles.map(PROJECTILE.unpack),
      zones: base.zones.map(ZONE.unpack),
      orbitals: base.orbitals.map(ORBITAL.unpack),
      pickups: base.pickups.map(PICKUP.unpack),
      events
    };
  }
}

/** One self-contained frame. */
export const encodeSnapshot = (s: Snapshot): Uint8Array<ArrayBuffer> => new SnapshotEncoder().encode(s);
export function decodeSnapshot(bytes: Uint8Array): Snapshot {
  const s = new SnapshotDecoder().decode(bytes);
  if (!s) throw new RangeError('not a self-contained snapshot');
  return s;
}

/* ---------- Events ---------- */

const EVENT_TYPES = Object.keys({
  hit: 1, hurt: 1, heal: 1, kill: 1, fx: 1, cast: 1, 'enemy-cast': 1, pickup: 1, 'level-up': 1, 'card-taken': 1,
  downed: 1, revived: 1, died: 1, 'shard-start': 1, 'shard-done': 1, 'boss-spawn': 1, 'boss-phase': 1,
  'boss-dead': 1, 'rift-open': 1, ping: 1
} satisfies Record<GameEvent['type'], 1>) as Array<GameEvent['type']>;

const CARD_IDS = [...Object.keys(SKILL_NODES), ...Object.keys(MUTATIONS)];
/** Half-unit precision is plenty for sparks. */
const FX_POS = POS / 4;

function writeEvent(w: ByteWriter, e: GameEvent, o: Origin): void {
  const at = (x: number, y: number): void => {
    w.int(quantise(x - o.x, FX_POS));
    w.int(quantise(y - o.y, FX_POS));
  };
  const n = (v: number): void => w.uint(Math.max(0, quantise(v, 1)));
  w.u8(EVENT_TYPES.indexOf(e.type));
  switch (e.type) {
    case 'hit':
      n(e.target);
      at(e.x, e.y);
      w.uint(Math.max(0, quantise(e.amount, 1)) * 2 + (e.crit ? 1 : 0));
      n(e.source);
      break;
    case 'hurt':
      n(e.player);
      n(e.amount);
      at(e.x, e.y);
      break;
    case 'heal':
      n(e.player);
      w.uint(Math.max(0, quantise(e.amount, 10)));
      break;
    case 'kill':
      w.u8(enumIndex(KINDS.enemy, e.kind));
      at(e.x, e.y);
      w.uint(Math.max(0, quantise(e.source, 1)) * 4 + (e.elite ? 1 : 0) + (e.awakened ? 2 : 0));
      break;
    case 'fx': {
      const line = e.x2 !== e.x || e.y2 !== e.y;
      w.u8(enumIndex(KINDS.fx, e.fx) * 2 + (line ? 1 : 0));
      at(e.x, e.y);
      if (line) at(e.x2, e.y2);
      n(e.radius);
      n(e.owner);
      break;
    }
    case 'cast':
      n(e.player);
      w.u8(enumIndex(KINDS.playerAction, e.ability));
      n(e.combo);
      break;
    case 'enemy-cast':
      n(e.id);
      w.u8(enumIndex(KINDS.enemy, e.kind));
      at(e.x, e.y);
      break;
    case 'pickup':
      n(e.player);
      w.u8(enumIndex(KINDS.pickup, e.kind));
      at(e.x, e.y);
      break;
    case 'level-up':
      n(e.player);
      n(e.level);
      break;
    case 'card-taken': {
      n(e.player);
      const index = CARD_IDS.indexOf(e.cardId);
      w.uint(index + 1);
      if (index < 0) w.text(e.cardId);
      break;
    }
    case 'downed':
    case 'revived':
    case 'died':
      n(e.player);
      break;
    case 'shard-start':
    case 'shard-done':
      n(e.index);
      break;
    case 'boss-spawn':
      w.u8(enumIndex(KINDS.enemy, e.kind));
      break;
    case 'boss-phase':
      n(e.phase);
      break;
    case 'boss-dead':
      w.u8(enumIndex(KINDS.enemy, e.kind));
      at(e.x, e.y);
      break;
    case 'rift-open':
      at(e.x, e.y);
      break;
    case 'ping':
      n(e.player);
      at(e.x, e.y);
      break;
  }
}

function readEvent(r: ByteReader, o: Origin): GameEvent {
  // Object literals evaluate in order, so these reads happen in the order written.
  const x = (): number => r.int() / FX_POS + o.x;
  const y = (): number => r.int() / FX_POS + o.y;
  const n = (): number => r.uint();
  const enemy = () => enumValue(KINDS.enemy, r.u8());
  const type = EVENT_TYPES[r.u8()];
  switch (type) {
    case 'hit': {
      const target = n();
      const px = x();
      const py = y();
      const amount = n();
      return { type, target, x: px, y: py, amount: amount >>> 1, crit: (amount & 1) > 0, source: n() };
    }
    case 'hurt':
      return { type, player: n(), amount: n(), x: x(), y: y() };
    case 'heal':
      return { type, player: n(), amount: n() / 10 };
    case 'kill': {
      const kind = enemy();
      const px = x();
      const py = y();
      const bits = n();
      return { type, kind, x: px, y: py, elite: (bits & 1) > 0, awakened: (bits & 2) > 0, source: bits >>> 2 };
    }
    case 'fx': {
      const head = r.u8();
      const px = x();
      const py = y();
      const line = (head & 1) > 0;
      return {
        type, fx: enumValue(KINDS.fx, head >> 1), x: px, y: py, x2: line ? x() : px, y2: line ? y() : py,
        radius: n(), owner: n()
      };
    }
    case 'cast':
      return { type, player: n(), ability: enumValue(KINDS.playerAction, r.u8()), combo: n() };
    case 'enemy-cast':
      return { type, id: n(), kind: enemy(), x: x(), y: y() };
    case 'pickup':
      return { type, player: n(), kind: enumValue(KINDS.pickup, r.u8()), x: x(), y: y() };
    case 'level-up':
      return { type, player: n(), level: n() };
    case 'card-taken': {
      const player = n();
      const index = n();
      return { type, player, cardId: index ? (CARD_IDS[index - 1] ?? '') : r.text() };
    }
    case 'downed':
    case 'revived':
    case 'died':
      return { type, player: n() };
    case 'shard-start':
    case 'shard-done':
      return { type, index: n() };
    case 'boss-spawn':
      return { type, kind: enemy() };
    case 'boss-phase':
      return { type, phase: n() };
    case 'boss-dead':
      return { type, kind: enemy(), x: x(), y: y() };
    case 'rift-open':
      return { type, x: x(), y: y() };
    case 'ping':
      return { type, player: n(), x: x(), y: y() };
    default:
      throw new RangeError('unknown event');
  }
}
