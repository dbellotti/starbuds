import type {
  AffixId, ClassId, EnemyAction, EnemyKind, MoveState, OrbitalKind, PickupKind, PlayerAction, PlayerInput,
  PlayerStatus, ProjectileKind, StageRecord, StatId, ZoneKind
} from '@starbuds/shared';

import type { World } from './world';

/** Fully resolved numbers after class base + every mod. Recomputed by `recomputeStats`. */
export interface Stats {
  /** Multipliers: 1 = base. */
  damage: number;
  attackSpeed: number;
  cooldown: number;
  area: number;
  knockback: number;
  dashCooldown: number;
  magnet: number;
  xpGain: number;
  luck: number;
  /** Absolutes. */
  maxHp: number;
  moveSpeed: number;
  regen: number;
  armor: number;
  critChance: number;
  critDamage: number;
  projectiles: number;
  pierce: number;
  dashCharges: number;
  lifesteal: number;
}

export interface Player extends MoveState {
  id: number;
  name: string;
  classId: ClassId;
  /** See `PlayerSetup.screen`. */
  screen: number;
  /** Width over height of the screen they play on. Set by the room. */
  aspect: number;
  /** Their connection is down: nobody has to wait for them. Set by the room. */
  away: boolean;
  input: PlayerInput;
  prev: PlayerInput;
  aim: number;
  status: PlayerStatus;
  action: PlayerAction;
  actionT: number;
  hp: number;
  shield: number;
  shieldT: number;
  iframes: number;
  level: number;
  xp: number;
  primaryCd: number;
  secondaryCd: number;
  secondaryCdMax: number;
  dashCharges: number;
  dashCd: number;
  /** 0..1 */
  ult: number;
  revive: number;
  bleedout: number;
  /** Self-revives left this run. */
  winds: number;
  rerolls: number;
  /** Permanent mods from the Silo. */
  ranks: Record<string, number>;
  /** Node id or mutation id -> stacks. */
  build: Map<string, number>;
  buildOrder: string[];
  stats: Stats;
  /** Scratch counters and timers for upgrades, keyed by upgrade id. Missing = 0. */
  mem: Record<string, number>;
  totals: { kills: number; damage: number; taken: number; revives: number; stardust: number };
  /** One per stage played, the current one last. Written, never read, by the sim. */
  records: StageRecord[];
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Knockback velocity, decays by itself. */
  kx: number;
  ky: number;
  aim: number;
  radius: number;
  scale: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  damage: number;
  speed: number;
  action: EnemyAction;
  /** Seconds since the action began. */
  actionT: number;
  awakened: boolean;
  elite: boolean;
  boss: boolean;
  affixes: AffixId[];
  phase: number;
  targetId: number;
  slow: number;
  slowT: number;
  stunT: number;
  /** Seconds since last damage taken. */
  sinceHurt: number;
  bleeds: Array<{ dps: number; t: number; owner: number }>;
  tauntedBy: number;
  tauntT: number;
  /** Player ids that already hit this enemy (Foretold). */
  hitBy: number[];
  /** Scratch for AI. Missing = 0. */
  mem: Record<string, number>;
  dead: boolean;
}

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  hostile: boolean;
  owner: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  z: number;
  damage: number;
  /** Further targets it may pass through. */
  pierce: number;
  ttl: number;
  knockback: number;
  /** False for lobbed things that only matter where they land. */
  collides: boolean;
  /** Passes over walls. */
  ghost: boolean;
  /** Damage bucket, see HitOptions. */
  via: HitVia;
  crit?: boolean;
  hitIds: number[];
  dead: boolean;
  /** Called every tick before moving (homing, arcs). */
  onStep?: (w: World, p: Projectile) => void;
  /** Called after damage is dealt to a target. */
  onHit?: (w: World, p: Projectile, target: Enemy | Player) => void;
  /** Called once when it dies for any reason: wall, ttl or last target. */
  onEnd?: (w: World, p: Projectile) => void;
}

export interface Zone {
  id: number;
  kind: ZoneKind;
  hostile: boolean;
  owner: number;
  x: number;
  y: number;
  radius: number;
  angle: number;
  length: number;
  width: number;
  t: number;
  life: number;
  dead: boolean;
  onStep?: (w: World, z: Zone) => void;
  /** With `tickEvery`, called repeatedly. */
  tickEvery?: number;
  nextTick: number;
  onTick?: (w: World, z: Zone) => void;
  onEnd?: (w: World, z: Zone) => void;
}

export interface Orbital {
  id: number;
  kind: OrbitalKind;
  owner: number;
  x: number;
  y: number;
  mem: Record<string, number>;
  dead: boolean;
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  t: number;
  dead: boolean;
}

export type HitVia = 'primary' | 'secondary' | 'ultimate' | 'dash' | 'proc' | 'dot';

export interface HitOptions {
  /** Player id, or 0 for the world. */
  source: number;
  via: HitVia;
  /** Force or forbid a crit. Undefined rolls normally. `dot` never crits. */
  crit?: boolean;
  /** Knockback impulse in units/s and its origin. */
  knockback?: number;
  fromX?: number;
  fromY?: number;
}

export type ModTotals = Partial<Record<StatId, number>>;
