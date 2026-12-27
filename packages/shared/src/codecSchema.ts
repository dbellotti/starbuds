import { quantise, quantiseUp, type ByteReader, type ByteWriter } from './codecBytes';
import { TICK_RATE } from './constants';
import { AFFIX_IDS, ENEMIES, type AffixId, type EnemyKind } from './content/enemies';
import type {
  EnemyAction, EnemySnap, FxKind, OrbitalKind, OrbitalSnap, PickupKind, PickupSnap, PlayerAction, PlayerSnap,
  PlayerStatus, ProjectileKind, ProjectileSnap, ShardState, StagePhase, StageState, ZoneKind, ZoneSnap
} from './protocol';

/** Written as a record so that adding a kind to the protocol without adding it here is a type error. */
const names = <T extends string>(all: Record<T, 1>): readonly T[] => Object.keys(all) as T[];

const STATUS = names<PlayerStatus>({ alive: 1, downed: 1, dead: 1 });
const PLAYER_ACTION = names<PlayerAction>({ none: 1, primary: 1, secondary: 1, ultimate: 1, dash: 1 });
const ENEMY_KIND = Object.keys(ENEMIES) as EnemyKind[];
const ENEMY_ACTION = names<EnemyAction>({
  idle: 1, move: 1, windup: 1, attack: 1, recover: 1, stunned: 1, hidden: 1
});
const PROJECTILE_KIND = names<ProjectileKind>({
  bolt: 1, thunderbolt: 1, 'chick-bolt': 1, egg: 1, 'homing-egg': 1, knife: 1, boulder: 1, meteor: 1, herd: 1,
  glob: 1, junk: 1, stone: 1, feather: 1, straw: 1, blade: 1, bale: 1, orb: 1, shard: 1
});
const ZONE_KIND = names<ZoneKind>({
  'warn-circle': 1, 'warn-line': 1, 'warn-cone': 1, 'warn-ring': 1, gravity: 1, 'black-hole': 1, dome: 1,
  cracked: 1, fire: 1, poison: 1, spores: 1, 'feather-wall': 1, 'burning-row': 1, beam: 1, decoy: 1, storm: 1,
  'time-bubble': 1, 'corpse-bomb': 1
});
const ORBITAL_KIND = names<OrbitalKind>({ chick: 1, satellite: 1, boulder: 1 });
const PICKUP_KIND = names<PickupKind>({ xp: 1, 'xp-big': 1, berry: 1, chest: 1, stardust: 1 });
const STAGE_PHASE = names<StagePhase>({ intro: 1, hunt: 1, boss: 1, cleared: 1 });
const FX_KIND = names<FxKind>({
  'bolt-hit': 1, arc: 1, thunder: 1, 'egg-burst': 1, 'meteor-impact': 1, slam: 1, spear: 1, claw: 1, dive: 1,
  'clone-strike': 1, shockwave: 1, nova: 1, explosion: 1, feathers: 1, summon: 1, blink: 1, howl: 1,
  'ward-break': 1, taunt: 1, 'boulder-impact': 1, collapse: 1, reflect: 1, 'stone-ring': 1
});
export const KINDS = {
  playerAction: PLAYER_ACTION, enemy: ENEMY_KIND, pickup: PICKUP_KIND, fx: FX_KIND
};

export const enumIndex = <T extends string>(all: readonly T[], value: T): number => Math.max(0, all.indexOf(value));
export const enumValue = <T extends string>(all: readonly T[], index: number): T => all[index] ?? all[0];

/* ---------- Quantisation ---------- */

/** Steps per world unit. */
export const POS = 8;
/** Finer for players: client prediction replays from these. */
const PLAYER_POS = 32;
const PLAYER_VEL = 8;
const CLOCK = 60;
/** Fine enough that the client knows the exact tick on which a cooldown ends. */
const COOLDOWN = 240;
const TAU = Math.PI * 2;
const angle = (a: number): number => quantise(a, 256 / TAU) & 255;
const unangle = (a: number): number => (a > 127 ? a - 256 : a) * (TAU / 256);
const ratio = (v: number): number => Math.min(255, Math.max(0, quantiseUp(v, 255)));

/* ---------- Schemas ---------- */

/** `rec[0]` is the entity id; field i lives at `rec[i + 1]`. */
export type Rec = number[];

/**
 * How the receiver guesses a field from the previous snapshot. Only wrong guesses cost bytes.
 * `move`: advance by the velocity field at `by`. `clock`: advance `rate` per tick (never below 0);
 * with `by`, restart from 0 when that field changed. `turn`: 8-bit wrapping angle.
 */
interface Field {
  guess: 'same' | 'move' | 'clock' | 'turn';
  /** Errors up to this many steps are not worth sending. The error never accumulates. */
  slack: number;
  by: number;
  rate: number;
  axis: 0 | 1 | 2;
}
const field = (f: Partial<Field>): Field => ({ guess: 'same', slack: 0, by: 0, rate: 0, axis: 0, ...f });
const same = (slack = 0): Field => field({ slack });
const place = (axis: 1 | 2, slack: number): Field => field({ axis, slack });
const move = (axis: 1 | 2, by: number, rate: number, slack: number): Field =>
  field({ guess: 'move', axis, by, rate, slack });
const clock = (rate: number, slack: number, by = 0): Field => field({ guess: 'clock', rate, slack, by });
const turn = (slack: number): Field => field({ guess: 'turn', slack });

export interface Schema<T> {
  fields: Field[];
  /** Position steps per world unit, for entities first seen relative to the viewer. */
  pos: number;
  pack: (e: T) => Rec;
  unpack: (r: Rec) => T;
}

const flags = (...bits: boolean[]): number => bits.reduce((sum, b, i) => sum | (b ? 1 << i : 0), 0);

export const PLAYER: Schema<PlayerSnap> = {
  pos: PLAYER_POS,
  fields: [
    // The most often changed fields come first so the change mask stays short.
    move(1, 3, PLAYER_POS / PLAYER_VEL / TICK_RATE, 0), move(2, 4, PLAYER_POS / PLAYER_VEL / TICK_RATE, 0),
    same(), same(), turn(0), same(), clock(CLOCK / TICK_RATE, 1, 6), clock(1, 0), same(), same(), same(), same(),
    clock(-COOLDOWN / TICK_RATE, 0), same(), same(), clock(-COOLDOWN / TICK_RATE, 0), same(), same(), same(), same(), same(), same(), same(),
    clock(-1, 1), same()
  ],
  pack: (p) => [
    p.id, quantise(p.x, PLAYER_POS), quantise(p.y, PLAYER_POS), quantise(p.vx, PLAYER_VEL),
    quantise(p.vy, PLAYER_VEL), angle(p.aim), enumIndex(PLAYER_ACTION, p.action), quantise(p.actionT, CLOCK),
    quantise(p.ack, 1), quantise(p.xp, 1), quantise(p.ult, 200), quantiseUp(p.hp, 2), flags(p.invulnerable),
    quantise(p.secondaryCd, COOLDOWN), quantise(p.secondaryCdMax, COOLDOWN), quantise(p.dashCharges, 1),
    quantise(p.dashCd, COOLDOWN), enumIndex(STATUS, p.status), quantise(p.maxHp, 1), quantiseUp(p.shield, 1),
    quantise(p.level, 1), quantise(p.xpNext, 1), quantise(p.dashMax, 1), quantise(p.revive, 200),
    quantise(p.bleedout, TICK_RATE), quantise(p.moveSpeed, 32)
  ],
  unpack: (r) => ({
    id: r[0], x: r[1] / PLAYER_POS, y: r[2] / PLAYER_POS, vx: r[3] / PLAYER_VEL, vy: r[4] / PLAYER_VEL,
    aim: unangle(r[5]), action: enumValue(PLAYER_ACTION, r[6]), actionT: r[7] / CLOCK, ack: r[8], xp: r[9],
    ult: r[10] / 200, hp: r[11] / 2, invulnerable: r[12] === 1, secondaryCd: r[13] / COOLDOWN,
    secondaryCdMax: r[14] / COOLDOWN, dashCharges: r[15], dashCd: r[16] / COOLDOWN,
    status: enumValue(STATUS, r[17]), maxHp: r[18], shield: r[19], level: r[20], xpNext: r[21], dashMax: r[22],
    revive: r[23] / 200, bleedout: r[24] / TICK_RATE, moveSpeed: r[25] / 32
  })
};

const affixMask = (list: AffixId[]): number => list.reduce((m, a) => m | (1 << enumIndex(AFFIX_IDS, a)), 0);

export const ENEMY: Schema<EnemySnap> = {
  pos: POS,
  fields: [
    move(1, 3, POS / TICK_RATE, 3), move(2, 4, POS / TICK_RATE, 3), same(6), same(6), turn(4), same(), same(),
    clock(CLOCK / TICK_RATE, 3, 6), same(), same(), same(), same(), same(), same()
  ],
  pack: (e) => [
    e.id, quantise(e.x, POS), quantise(e.y, POS), quantise(e.vx, 1), quantise(e.vy, 1), angle(e.aim),
    enumIndex(ENEMY_ACTION, e.action), ratio(e.hp), quantise(e.actionT, CLOCK), ratio(e.shield),
    flags(e.awakened, e.elite, e.slowed, e.bleeding), enumIndex(ENEMY_KIND, e.kind), affixMask(e.affixes),
    quantise(e.scale, 32), quantise(e.phase, 1)
  ],
  unpack: (r) => ({
    id: r[0], x: r[1] / POS, y: r[2] / POS, vx: r[3], vy: r[4], aim: unangle(r[5]),
    action: enumValue(ENEMY_ACTION, r[6]), hp: r[7] / 255, actionT: r[8] / CLOCK, shield: r[9] / 255,
    awakened: (r[10] & 1) > 0, elite: (r[10] & 2) > 0, slowed: (r[10] & 4) > 0, bleeding: (r[10] & 8) > 0,
    kind: enumValue(ENEMY_KIND, r[11]), affixes: AFFIX_IDS.filter((_, i) => (r[12] & (1 << i)) > 0),
    scale: r[13] / 32, phase: r[14]
  })
};

export const PROJECTILE: Schema<ProjectileSnap> = {
  pos: POS,
  fields: [
    move(1, 3, POS / TICK_RATE, 2), move(2, 4, POS / TICK_RATE, 2), same(1), same(1), same(), same(), same(1), same()
  ],
  pack: (p) => [
    p.id, quantise(p.x, POS), quantise(p.y, POS), quantise(p.vx, 1), quantise(p.vy, 1), quantise(p.z, 4),
    enumIndex(PROJECTILE_KIND, p.kind) * 2 + (p.hostile ? 1 : 0), quantise(p.radius, 4), quantise(p.owner, 1)
  ],
  unpack: (r) => ({
    id: r[0], x: r[1] / POS, y: r[2] / POS, vx: r[3], vy: r[4], z: r[5] / 4,
    kind: enumValue(PROJECTILE_KIND, r[6] >> 1), hostile: (r[6] & 1) > 0, radius: r[7] / 4, owner: r[8]
  })
};

export const ZONE: Schema<ZoneSnap> = {
  pos: POS,
  fields: [
    place(1, 2), place(2, 2), clock(2, 2), same(1), same(), same(1), same(1), same(), same(), same()
  ],
  // The angle keeps 12 bits: a long beam's far end shows every step. It is unbounded, so a spin never jumps.
  // Width is a full angle for cones, hence the fine steps.
  pack: (z) => [
    z.id, quantise(z.x, POS), quantise(z.y, POS), quantise(z.t, CLOCK), quantise(z.radius, 4),
    quantise(z.angle, 4096 / TAU), quantise(z.length, 4), quantise(z.width, 64), quantise(z.life, CLOCK),
    enumIndex(ZONE_KIND, z.kind) * 2 + (z.hostile ? 1 : 0), quantise(z.owner, 1)
  ],
  unpack: (r) => ({
    id: r[0], x: r[1] / POS, y: r[2] / POS, t: r[3] / CLOCK, radius: r[4] / 4, angle: (r[5] * TAU) / 4096,
    length: r[6] / 4, width: r[7] / 64, life: r[8] / CLOCK, kind: enumValue(ZONE_KIND, r[9] >> 1),
    hostile: (r[9] & 1) > 0, owner: r[10]
  })
};

export const ORBITAL: Schema<OrbitalSnap> = {
  pos: POS,
  fields: [place(1, 2), place(2, 2), same(), same()],
  pack: (o) => [o.id, quantise(o.x, POS), quantise(o.y, POS), enumIndex(ORBITAL_KIND, o.kind), quantise(o.owner, 1)],
  unpack: (r) => ({ id: r[0], x: r[1] / POS, y: r[2] / POS, kind: enumValue(ORBITAL_KIND, r[3]), owner: r[4] })
};

export const PICKUP: Schema<PickupSnap> = {
  pos: POS,
  fields: [place(1, 2), place(2, 2), same()],
  pack: (p) => [p.id, quantise(p.x, POS), quantise(p.y, POS), enumIndex(PICKUP_KIND, p.kind)],
  unpack: (r) => ({ id: r[0], x: r[1] / POS, y: r[2] / POS, kind: enumValue(PICKUP_KIND, r[3]) })
};

type StageHead = Omit<StageState, 'shards'>;
export const STAGE: Schema<StageHead> = {
  pos: POS,
  fields: [clock(-1, 1), same(), same(), same(), same(), same(), place(1, 0), place(2, 0), same()],
  pack: (s) => [
    1, quantise(s.timer, TICK_RATE), quantise(s.threat, 16), quantise(s.index, 1), enumIndex(STAGE_PHASE, s.phase),
    quantise(s.bossId, 1), s.rift ? 1 : 0, quantise(s.rift?.x ?? 0, POS), quantise(s.rift?.y ?? 0, POS),
    quantise(s.rift?.progress ?? 0, 250)
  ],
  unpack: (r) => ({
    timer: r[1] / TICK_RATE, threat: r[2] / 16, index: r[3], phase: enumValue(STAGE_PHASE, r[4]), bossId: r[5],
    rift: r[6] ? { x: r[7] / POS, y: r[8] / POS, progress: r[9] / 250 } : null
  })
};

/** Shards have no id; the codec sets `rec[0]` to index + 1. */
export const SHARD: Schema<ShardState> = {
  pos: POS,
  fields: [place(1, 0), place(2, 0), same(), same()],
  pack: (s) => [0, quantise(s.x, POS), quantise(s.y, POS), quantise(s.progress, 250), flags(s.done, s.active)],
  unpack: (r) => ({
    x: r[1] / POS, y: r[2] / POS, progress: r[3] / 250, done: (r[4] & 1) > 0, active: (r[4] & 2) > 0
  })
};

/* ---------- List coding ---------- */

export interface Origin {
  x: number;
  y: number;
}

function guess(f: Field, i: number, base: Rec, cur: Rec, dt: number): number {
  const b = base[i + 1];
  switch (f.guess) {
    case 'move':
      return b + Math.round(base[f.by] * f.rate * dt);
    case 'clock':
      if (f.by && cur[f.by] !== base[f.by]) return 0;
      return f.rate < 0 && b >= 0 ? Math.max(0, b + f.rate * dt) : b + f.rate * dt;
    default:
      return b;
  }
}

const firstGuess = (f: Field, origin: Origin, pos: number): number =>
  f.axis === 1 ? Math.round(origin.x * pos) : f.axis === 2 ? Math.round(origin.y * pos) : 0;

const SAME = 0;
const CHANGED = 1;
const GONE = 2;

/**
 * Writes `recs` as changes from `base` and returns what the receiver now holds, which is the next base.
 * Both lists are sorted by id. Layout: 2-bit fate of every base entity, changed ones, then new ones.
 */
export function writeList<T>(
  w: ByteWriter, schema: Schema<T>, base: Rec[], recs: Rec[], origin: Origin, dt: number
): Rec[] {
  const { fields } = schema;
  const kept: Rec[] = [];
  const masks: number[] = [];
  const news: Rec[] = [];
  let bits = 0;
  let bitCount = 0;
  let j = 0;
  for (const b of base) {
    while (j < recs.length && recs[j][0] < b[0]) news.push(recs[j++]);
    let fate = GONE;
    if (j < recs.length && recs[j][0] === b[0]) {
      const cur = recs[j++];
      let mask = 0;
      for (let i = 0; i < fields.length; i += 1) {
        const g = guess(fields[i], i, b, cur, dt);
        let diff = cur[i + 1] - g;
        if (fields[i].guess === 'turn') diff = ((diff + 128) & 255) - 128;
        if (Math.abs(diff) > fields[i].slack) mask |= 1 << i;
        else cur[i + 1] = fields[i].guess === 'turn' ? g & 255 : g;
      }
      fate = mask ? CHANGED : SAME;
      kept.push(cur);
      masks.push(mask);
    }
    bits |= fate << bitCount;
    bitCount += 2;
    if (bitCount === 8) {
      w.u8(bits);
      bits = 0;
      bitCount = 0;
    }
  }
  if (bitCount) w.u8(bits);
  while (j < recs.length) news.push(recs[j++]);

  // Changed fields. The base is walked again because `cur` already holds final values.
  let bi = 0;
  for (let k = 0; k < kept.length; k += 1) {
    if (!masks[k]) continue;
    const cur = kept[k];
    while (base[bi][0] !== cur[0]) bi += 1;
    w.uint(masks[k]);
    for (let i = 0; i < fields.length; i += 1) {
      if (!(masks[k] & (1 << i))) continue;
      let diff = cur[i + 1] - guess(fields[i], i, base[bi], cur, dt);
      if (fields[i].guess === 'turn') diff = ((diff + 128) & 255) - 128;
      w.int(diff);
    }
  }

  w.uint(news.length);
  let last = 0;
  for (const cur of news) {
    w.uint(cur[0] - last);
    last = cur[0];
    for (let i = 0; i < fields.length; i += 1) w.int(cur[i + 1] - firstGuess(fields[i], origin, schema.pos));
  }
  return recs;
}

export function readList<T>(r: ByteReader, schema: Schema<T>, base: Rec[], origin: Origin, dt: number): Rec[] {
  const { fields } = schema;
  const fates: number[] = [];
  let bits = 0;
  for (let i = 0; i < base.length; i += 1) {
    if (i % 4 === 0) bits = r.u8();
    fates.push((bits >> ((i % 4) * 2)) & 3);
  }
  const out: Rec[] = [];
  for (let k = 0; k < base.length; k += 1) {
    if (fates[k] === GONE) continue;
    const b = base[k];
    const mask = fates[k] === CHANGED ? r.uint() : 0;
    const cur: Rec = [b[0]];
    for (let i = 0; i < fields.length; i += 1) {
      let v = guess(fields[i], i, b, cur, dt);
      if (mask & (1 << i)) v += r.int();
      cur.push(fields[i].guess === 'turn' ? v & 255 : v);
    }
    out.push(cur);
  }
  const count = r.count();
  let last = 0;
  for (let k = 0; k < count; k += 1) {
    last += r.uint();
    const cur: Rec = [last];
    for (let i = 0; i < fields.length; i += 1) cur.push(r.int() + firstGuess(fields[i], origin, schema.pos));
    out.push(cur);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
