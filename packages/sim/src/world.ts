import {
  MAX_ENEMIES, SHARD_RADIUS, TICK_DT, Rng, STAGES, emptyInput, generateLevel, xpForLevel
} from '@starbuds/shared';
import type {
  ClassId, Draft, EnemyKind, FxKind, GameEvent, LevelData, PlayerInput, RunSummary, Snapshot, StageState
} from '@starbuds/shared';

import { gather, stepDirector, startStage } from './director';
import { pickDraft, rerollDraft } from './drafts';
import { stepEnemies } from './enemies';
import { stepPickups } from './pickups';
import { createPlayer, stepOrbitals, stepPlayers } from './players';
import { stepProjectiles } from './projectiles';
import type { Enemy, Orbital, Pickup, Player, Projectile, Zone } from './types';
import { stepZones } from './zones';

export interface PlayerSetup {
  id: number;
  name: string;
  classId: ClassId;
  ranks: Record<string, number>;
  /** People with the same number here share a screen, so they cannot wander apart. 0: a screen of their own. */
  screen?: number;
}

export interface WorldOptions {
  seed: number;
  night: number;
  /** Nobody online: a menu or a draft may stop time. */
  solo: boolean;
  players: PlayerSetup[];
  /** Tests and tools only. */
  startStage?: number;
}

const CELL = 64;

/**
 * One run of the game. Deterministic: same options + same inputs = same result.
 * Never uses Math.random, Date or timers. Order of systems in `step` is part of the contract.
 */
export class World {
  readonly rng: Rng;
  readonly seed: number;
  readonly night: number;
  readonly solo: boolean;
  /** Everybody in this online run is at one computer, so nobody elsewhere minds waiting for cards. */
  gathered = false;
  /** Nobody to pick you up, so you get to do it yourself once. */
  readonly alone: boolean;
  tick = 0;
  /** Seconds of un-paused play. */
  time = 0;
  level!: LevelData;
  /** Bumped whenever `level` changes so the room knows to resend it. */
  levelVersion = 0;
  stage!: StageState;
  outcome: 'victory' | 'defeat' | null = null;
  killedBy: EnemyKind | null = null;
  userPaused = false;

  players: Player[] = [];
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  orbitals: Orbital[] = [];
  pickups: Pickup[] = [];
  events: GameEvent[] = [];
  /** The draft each player is looking at, plus how many more are queued. */
  drafts = new Map<number, Draft>();
  draftQueue = new Map<number, Array<Draft['kind']>>();

  /** Scratch for the director. Missing = 0. */
  mem: Record<string, number> = {};
  private nextId = 100;
  private grid = new Map<number, Enemy[]>();

  constructor(options: WorldOptions) {
    this.seed = options.seed >>> 0;
    this.rng = new Rng(this.seed);
    this.night = options.night;
    this.solo = options.solo;
    this.alone = options.solo && options.players.length === 1;
    this.loadStage(options.startStage ?? 0);
    for (const setup of options.players) this.addPlayer(setup);
    gather(this);
  }

  /* ----- Room-facing API ----- */

  addPlayer(setup: PlayerSetup): Player {
    const player = createPlayer(this, setup);
    this.openRecord(player);
    this.players.push(player);
    return player;
  }

  removePlayer(id: number): void {
    this.players = this.players.filter((p) => p.id !== id);
    this.orbitals = this.orbitals.filter((o) => o.owner !== id);
    this.drafts.delete(id);
    this.draftQueue.delete(id);
  }

  setInput(id: number, input: PlayerInput): void {
    const player = this.player(id);
    if (player) player.input = input;
  }

  pickDraft(playerId: number, draftId: number, index: number): boolean {
    return pickDraft(this, playerId, draftId, index);
  }

  rerollDraft(playerId: number, draftId: number): boolean {
    return rerollDraft(this, playerId, draftId);
  }

  get paused(): boolean {
    return (this.solo && this.userPaused) || ((this.solo || this.gathered) && this.drafts.size > 0);
  }

  step(): void {
    this.tick += 1;
    if (this.paused || this.outcome) return;
    this.time += TICK_DT;
    this.rebuildGrid();
    stepPlayers(this);
    stepOrbitals(this);
    stepEnemies(this);
    stepProjectiles(this);
    stepZones(this);
    stepPickups(this);
    this.keepRecords();
    stepDirector(this);
    this.enemies = compact(this.enemies);
    this.projectiles = compact(this.projectiles);
    this.zones = compact(this.zones);
    this.orbitals = compact(this.orbitals);
    this.pickups = compact(this.pickups);
    for (const p of this.players) p.prev = p.input;
  }

  /** Events accumulate until taken; the room takes them once per snapshot sent. */
  takeEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /* ----- Sim-facing helpers ----- */

  id(): number {
    this.nextId += 1;
    return this.nextId;
  }

  loadStage(index: number): void {
    this.level = generateLevel(this.seed, index);
    this.levelVersion += 1;
    this.enemies = [];
    this.projectiles = [];
    this.zones = [];
    this.pickups = [];
    this.mem = {};
    this.stage = {
      index: STAGES[index].index, phase: 'intro', timer: 3, threat: 0,
      shards: this.level.shards.map((s) => ({ ...s, progress: 0, done: false, active: false })),
      rift: null, bossId: 0
    };
    startStage(this);
    for (const p of this.players) this.openRecord(p);
  }

  private openRecord(p: Player): void {
    p.records.push({
      stage: this.stage.index, cleared: false, huntSeconds: 0, bossSeconds: 0, bossLeft: 1, level: p.level, damage: 0, taken: 0, downs: 0, hurtBy: {}
    });
  }

  private keepRecords(): void {
    const { phase } = this.stage;
    const boss = phase === 'boss' ? this.enemy(this.stage.bossId) : undefined;
    for (const p of this.players) {
      const r = p.records[p.records.length - 1];
      r.level = p.level;
      if (phase === 'hunt') r.huntSeconds += TICK_DT;
      else if (phase === 'boss') r.bossSeconds += TICK_DT;
      else if (phase === 'cleared') {
        r.cleared = true;
        r.bossLeft = 0;
      }
      if (boss) r.bossLeft = Math.max(0, boss.hp / boss.maxHp);
    }
  }

  player(id: number): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  enemy(id: number): Enemy | undefined {
    return this.enemies.find((e) => e.id === id && !e.dead);
  }

  livingPlayers(): Player[] {
    return this.players.filter((p) => p.status === 'alive');
  }

  nearestPlayer(x: number, y: number): Player | null {
    let best: Player | null = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.status !== 'alive') continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Living, hittable enemies whose body overlaps the circle. Hidden (burrowed) ones are excluded. */
  enemiesIn(x: number, y: number, r: number): Enemy[] {
    const out: Enemy[] = [];
    const reach = r + 48; // largest body radius
    for (let cy = Math.floor((y - reach) / CELL); cy <= Math.floor((y + reach) / CELL); cy += 1) {
      for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx += 1) {
        const bucket = this.grid.get(cy * 4096 + cx);
        if (!bucket) continue;
        for (const e of bucket) {
          if (e.dead || e.action === 'hidden') continue;
          const rr = r + e.radius;
          if ((e.x - x) ** 2 + (e.y - y) ** 2 <= rr * rr) out.push(e);
        }
      }
    }
    return out;
  }

  nearestEnemy(x: number, y: number, r: number, skip: number[] = []): Enemy | null {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of this.enemiesIn(x, y, r)) {
      if (skip.includes(e.id)) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  get enemyRoom(): number {
    return MAX_ENEMIES - this.enemies.length;
  }

  shardAt(x: number, y: number): number {
    return this.stage.shards.findIndex((s) => !s.done && Math.hypot(s.x - x, s.y - y) < SHARD_RADIUS);
  }

  emit(event: GameEvent): void {
    this.events.push(event);
  }

  fx(fx: FxKind, x: number, y: number, radius = 0, owner = 0, x2 = x, y2 = y): void {
    this.events.push({ type: 'fx', fx, x, y, x2, y2, radius, owner });
  }

  private rebuildGrid(): void {
    this.grid.clear();
    for (const e of this.enemies) this.gridAdd(e);
  }

  /** Call after pushing a new enemy mid-tick if it must be hittable this tick. */
  gridAdd(e: Enemy): void {
    const key = Math.floor(e.y / CELL) * 4096 + Math.floor(e.x / CELL);
    const bucket = this.grid.get(key);
    if (bucket) bucket.push(e);
    else this.grid.set(key, [e]);
  }

  /* ----- Output ----- */

  snapshot(events: GameEvent[]): Snapshot {
    return {
      tick: this.tick,
      paused: this.paused,
      stage: this.stage,
      players: this.players.map((p) => ({
        id: p.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy, aim: p.aim, status: p.status, action: p.action,
        actionT: p.actionT, hp: p.hp, maxHp: p.stats.maxHp, shield: p.shield, level: p.level, xp: p.xp,
        xpNext: xpForLevel(p.level), secondaryCd: p.secondaryCd, secondaryCdMax: p.secondaryCdMax,
        dashCharges: p.dashCharges, dashMax: p.stats.dashCharges, dashCd: p.dashCd, ult: p.ult, revive: p.revive,
        bleedout: p.bleedout, invulnerable: p.iframes > 0, ack: p.input.seq, moveSpeed: p.stats.moveSpeed
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id, kind: e.kind, x: e.x, y: e.y, vx: e.vx, vy: e.vy, aim: e.aim, hp: e.hp / e.maxHp,
        shield: e.maxShield > 0 ? e.shield / e.maxShield : 0, action: e.action, actionT: e.actionT,
        awakened: e.awakened, elite: e.elite, affixes: e.affixes, scale: e.scale, slowed: e.slowT > 0,
        bleeding: e.bleeds.length > 0, phase: e.phase
      })),
      projectiles: this.projectiles.map((p) => ({
        id: p.id, kind: p.kind, hostile: p.hostile, x: p.x, y: p.y, vx: p.vx, vy: p.vy, radius: p.radius, z: p.z,
        owner: p.owner
      })),
      zones: this.zones.map((z) => ({
        id: z.id, kind: z.kind, hostile: z.hostile, x: z.x, y: z.y, radius: z.radius, angle: z.angle,
        length: z.length, width: z.width, t: z.t, life: z.life, owner: z.owner
      })),
      orbitals: this.orbitals.map((o) => ({ id: o.id, kind: o.kind, owner: o.owner, x: o.x, y: o.y })),
      pickups: this.pickups.map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y })),
      events
    };
  }

  summary(abandoned = false): RunSummary {
    const won = this.outcome === 'victory';
    return {
      victory: won, abandoned, seconds: Math.round(this.time), stage: this.stage.index,
      night: this.night, killedBy: this.killedBy,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, classId: p.classId, level: p.level, kills: p.totals.kills,
        damage: Math.round(p.totals.damage), damageTaken: Math.round(p.totals.taken), revives: p.totals.revives,
        stardust: Math.round(p.totals.stardust), build: [...p.buildOrder],
        stages: p.records.map((r) => ({
          ...r, cleared: r.cleared || (won && r.stage === this.stage.index), bossLeft: won && r.stage === this.stage.index ? 0 : r.bossLeft,
          huntSeconds: Math.round(r.huntSeconds), bossSeconds: Math.round(r.bossSeconds), damage: Math.round(r.damage),
          taken: Math.round(r.taken), hurtBy: Object.fromEntries(Object.entries(r.hurtBy).map(([k, v]) => [k, Math.round(v)]))
        }))
      }))
    };
  }
}

function compact<T extends { dead: boolean }>(items: T[]): T[] {
  return items.some((i) => i.dead) ? items.filter((i) => !i.dead) : items;
}

export function freshInput(): PlayerInput {
  return emptyInput();
}
