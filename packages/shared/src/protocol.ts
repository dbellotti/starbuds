import type { ClassId } from './content/classes';
import type { AffixId, EnemyKind } from './content/enemies';
import type { Profile } from './content/meta';
import type { Rarity } from './content/mutations';
import type { LevelData } from './level';

/* ---------- Input ---------- */

export interface PlayerInput {
  /** Increments every client tick; echoed in PlayerSnap.ack for prediction. */
  seq: number;
  /** Move vector, length <= 1. */
  mx: number;
  my: number;
  /** Aim point in world units. */
  ax: number;
  ay: number;
  primary: boolean;
  secondary: boolean;
  dash: boolean;
  ultimate: boolean;
}

export function emptyInput(): PlayerInput {
  return { seq: 0, mx: 0, my: 0, ax: 0, ay: 0, primary: false, secondary: false, dash: false, ultimate: false };
}

/* ---------- Entity snapshots (what the renderer sees) ---------- */

export type PlayerStatus = 'alive' | 'downed' | 'dead';
/** Drives animation. `t` on the snap is seconds since the action began. */
export type PlayerAction = 'none' | 'primary' | 'secondary' | 'ultimate' | 'dash';

export interface PlayerSnap {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radians. */
  aim: number;
  status: PlayerStatus;
  action: PlayerAction;
  actionT: number;
  hp: number;
  maxHp: number;
  shield: number;
  level: number;
  xp: number;
  xpNext: number;
  /** Seconds remaining. */
  secondaryCd: number;
  secondaryCdMax: number;
  dashCharges: number;
  dashMax: number;
  dashCd: number;
  /** 0..1 */
  ult: number;
  /** 0..1 revive progress when downed; bleedout seconds otherwise unused. */
  revive: number;
  bleedout: number;
  invulnerable: boolean;
  /** Last processed input seq. */
  ack: number;
  /** Effective move speed, so prediction matches upgrades. */
  moveSpeed: number;
}

export type EnemyAction = 'idle' | 'move' | 'windup' | 'attack' | 'recover' | 'stunned' | 'hidden';

export interface EnemySnap {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aim: number;
  /** 0..1 */
  hp: number;
  /** 0..1 */
  shield: number;
  action: EnemyAction;
  actionT: number;
  awakened: boolean;
  elite: boolean;
  affixes: AffixId[];
  /** 1 = normal size. */
  scale: number;
  slowed: boolean;
  /** 0..MAX_BLEEDS, from every player together. */
  bleeds: number;
  /** Boss phase, 0-based. */
  phase: number;
}

export type ProjectileKind =
  | 'bolt' | 'thunderbolt' | 'chick-bolt' | 'egg' | 'homing-egg' | 'knife' | 'boulder' | 'meteor' | 'herd'
  | 'glob' | 'junk' | 'stone' | 'feather' | 'straw' | 'blade' | 'bale' | 'orb' | 'shard';

export interface ProjectileSnap {
  id: number;
  kind: ProjectileKind;
  hostile: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Arc height for lobbed things, world units. */
  z: number;
  /** Owning player id, or 0. */
  owner: number;
}

/** Persistent ground/area things. `warn-*` are telegraphs: `t/life` fills up, damage lands at the end. */
export type ZoneKind =
  | 'warn-circle' | 'warn-line' | 'warn-cone' | 'warn-ring'
  | 'gravity' | 'black-hole' | 'dome' | 'cracked' | 'fire' | 'poison' | 'spores' | 'feather-wall' | 'burning-row'
  | 'beam' | 'decoy' | 'storm' | 'time-bubble' | 'corpse-bomb';

export interface ZoneSnap {
  id: number;
  kind: ZoneKind;
  hostile: boolean;
  x: number;
  y: number;
  radius: number;
  /** Lines, cones, beams and walls. Radians / world units. Cone: `width` is the full angle. */
  angle: number;
  length: number;
  width: number;
  t: number;
  life: number;
  owner: number;
}

/** Things attached to players: chicks, satellites, boulders. */
export type OrbitalKind = 'chick' | 'satellite' | 'boulder';
export interface OrbitalSnap {
  id: number;
  kind: OrbitalKind;
  owner: number;
  x: number;
  y: number;
}

export type PickupKind = 'xp' | 'xp-big' | 'berry' | 'chest' | 'stardust';
export interface PickupSnap {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
}

export interface ShardState {
  x: number;
  y: number;
  /** 0..1 */
  progress: number;
  done: boolean;
  active: boolean;
}

export type StagePhase = 'intro' | 'hunt' | 'boss' | 'cleared';
export interface StageState {
  index: number;
  phase: StagePhase;
  /** Hunt: seconds left. Intro: countdown. Otherwise 0. */
  timer: number;
  threat: number;
  shards: ShardState[];
  rift: { x: number; y: number; progress: number } | null;
  bossId: number;
}

export interface Snapshot {
  tick: number;
  /** True while a solo draft pauses the world. */
  paused: boolean;
  stage: StageState;
  players: PlayerSnap[];
  enemies: EnemySnap[];
  projectiles: ProjectileSnap[];
  zones: ZoneSnap[];
  orbitals: OrbitalSnap[];
  pickups: PickupSnap[];
  /** Everything that happened since the previous snapshot sent to this client. */
  events: GameEvent[];
}

/* ---------- One-shot events: VFX, sound, numbers ---------- */

export type FxKind =
  | 'bolt-hit' | 'arc' | 'thunder' | 'egg-burst' | 'meteor-impact' | 'slam' | 'spear' | 'claw' | 'dive'
  | 'clone-strike' | 'shockwave' | 'nova' | 'explosion' | 'feathers' | 'summon' | 'blink' | 'howl' | 'ward-break'
  | 'taunt' | 'boulder-impact' | 'collapse' | 'reflect' | 'stone-ring';

export type GameEvent =
  | { type: 'hit'; target: number; x: number; y: number; amount: number; crit: boolean; source: number }
  | { type: 'hurt'; player: number; amount: number; x: number; y: number }
  | { type: 'heal'; player: number; amount: number }
  | { type: 'kill'; kind: EnemyKind; x: number; y: number; elite: boolean; awakened: boolean; source: number }
  /** x2/y2: end point for arcs and lines. radius: for area effects. owner: player id or 0. */
  | { type: 'fx'; fx: FxKind; x: number; y: number; x2: number; y2: number; radius: number; owner: number }
  | { type: 'cast'; player: number; ability: PlayerAction; combo: number }
  | { type: 'enemy-cast'; id: number; kind: EnemyKind; x: number; y: number }
  | { type: 'pickup'; player: number; kind: PickupKind; x: number; y: number }
  | { type: 'level-up'; player: number; level: number }
  | { type: 'card-taken'; player: number; cardId: string }
  | { type: 'downed'; player: number }
  | { type: 'revived'; player: number }
  | { type: 'died'; player: number }
  | { type: 'shard-start'; index: number }
  | { type: 'shard-done'; index: number }
  | { type: 'boss-spawn'; kind: EnemyKind }
  | { type: 'boss-phase'; phase: number }
  | { type: 'boss-dead'; kind: EnemyKind; x: number; y: number }
  | { type: 'rift-open'; x: number; y: number }
  | { type: 'ping'; player: number; x: number; y: number };

/* ---------- Drafts ---------- */

export type DraftKind = 'skill' | 'mutation';
export interface DraftCard {
  /** Skill node id or mutation id. */
  id: string;
  kind: DraftKind;
  rarity: Rarity | 'skill' | 'capstone';
}
export interface Draft {
  id: number;
  kind: DraftKind;
  cards: DraftCard[];
  rerolls: number;
}

/* ---------- Room / lobby ---------- */

export type RoomPhase = 'lobby' | 'playing' | 'summary';

export interface RoomPlayer {
  id: number;
  name: string;
  classId: ClassId;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
  /** Whose computer they play at, if it is not their own; else 0. */
  couch: number;
  /** Taken nodes + mutations this run, in order. */
  build: string[];
}

/** How one stage went for one player. For balance: play statistics and the simulator read it, the game does not. */
export interface StageRecord {
  stage: number;
  /** The boss died. */
  cleared: boolean;
  huntSeconds: number;
  /** 0 if the boss never woke. */
  bossSeconds: number;
  /** Share of the boss's health still there on leaving the stage, or at the end. 1 if it never woke. */
  bossLeft: number;
  /** On leaving the stage, or at the end. */
  level: number;
  damage: number;
  taken: number;
  downs: number;
  /** Health lost, by enemy kind, or `kind:zone` and `kind:projectile`. `world` when nobody living is to blame. */
  hurtBy: Record<string, number>;
}

export interface PlayerSummary {
  id: number;
  name: string;
  classId: ClassId;
  level: number;
  kills: number;
  damage: number;
  damageTaken: number;
  revives: number;
  stardust: number;
  build: string[];
  stages: StageRecord[];
}

export interface RunSummary {
  victory: boolean;
  /** The host called it off, so nobody lost. */
  abandoned: boolean;
  seconds: number;
  stage: number;
  night: number;
  /** What landed the final blow, if defeated. */
  killedBy: EnemyKind | null;
  players: PlayerSummary[];
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  solo: boolean;
  night: number;
  /** The host's choice: everybody shares one view and nobody walks out of it. */
  together: boolean;
  players: RoomPlayer[];
  summary: RunSummary | null;
}

/* ---------- Messages. Snapshots travel binary; the rest is JSON. ---------- */

export type ClientMessage =
  | { type: 'hello'; protocol: number; name: string; room: string | null; profile: Profile; token: string | null }
  | { type: 'input'; input: PlayerInput }
  | { type: 'pick-class'; classId: ClassId }
  | { type: 'ready'; ready: boolean }
  | { type: 'set-night'; night: number }
  | { type: 'set-together'; together: boolean }
  | { type: 'start' }
  /** Width over height of the sender's screen. Upright screens show more ground, and enemies must arrive from beyond it. */
  | { type: 'view'; aspect: number }
  | { type: 'draft-pick'; draftId: number; index: number }
  | { type: 'draft-reroll'; draftId: number }
  | { type: 'ping-world'; x: number; y: number }
  | { type: 'buy-meta'; id: string }
  | { type: 'back-to-lobby' }
  | { type: 'abandon' }
  | { type: 'pause'; paused: boolean }
  | { type: 'latency'; time: number }
  /**
   * From somebody else at the same computer, over the first one's connection. Null gives up their seat. `id` says who;
   * without it, the first of them.
   */
  | { type: 'couch'; id?: number; message: Exclude<ClientMessage, { type: 'couch' }> | null };

/** What others at the same computer need to hear; everything else they see on the first one's screen. */
export type CouchMessage = Extract<ServerMessage, { type: 'welcome' | 'draft' | 'profile' | 'error' }>;

export type ServerMessage =
  /** `token` lets a dropped client reclaim its seat within 60 s. */
  | { type: 'welcome'; playerId: number; token: string; room: RoomState; profile: Profile }
  | { type: 'room'; room: RoomState }
  | { type: 'level'; level: LevelData }
  | { type: 'draft'; draft: Draft | null }
  | { type: 'profile'; profile: Profile }
  | { type: 'latency'; time: number }
  | { type: 'error'; code: 'protocol' | 'full' | 'no-room' | 'kicked' | 'invalid'; message: string }
  /** `id` is who it is for; 0 when somebody could not be seated at all. */
  | { type: 'couch'; id: number; message: CouchMessage }
  | { type: 'snapshot'; snapshot: Snapshot };
