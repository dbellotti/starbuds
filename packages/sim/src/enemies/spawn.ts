import { ENEMIES } from '@starbuds/shared';
import type { AffixId, EnemyKind } from '@starbuds/shared';

import type { Enemy } from '../types';
import type { World } from '../world';

export interface SpawnOptions {
  awakened?: boolean;
  elite?: boolean;
  affixes?: AffixId[];
  /** Multiplies on top of the threat scaling. */
  hpScale?: number;
  scale?: number;
}

const FLOCK_SIZE = 9;

/**
 * The farm on Night 1 is where everybody learns the game, so it pulls its punches. Nothing else reads this: the
 * orchard, the crater and every later Night are as hard as ever.
 */
export const firstFarm = (w: World): boolean => w.night === 1 && w.stage.index === 0;
const EASY = { bite: 0.8, party: 0.12, hp: 0.95, crowd: 0.4, bossHp: 0.8, bossCrowd: 1.35, poison: 0.6 };

/** How hard a skunk's puddles sting, against its own bite. */
export const poisonFactor = (w: World): number => 0.45 * (firstFarm(w) ? EASY.poison : 1);

/** Toughness from how late it is, which Night, and how many are playing. 1 at the start of a solo Night 1. */
export function hpFactor(w: World): number {
  const easy = firstFarm(w);
  const crowd = (easy ? EASY.hp : 1) * (1 + (easy ? EASY.crowd : 0.5) * Math.max(0, w.players.length - 1));
  return (1 + 0.27 * w.stage.threat) * (1 + 0.11 * (w.night - 1)) * crowd;
}

export function damageFactor(w: World): number {
  // Revives forgive a lot, so blows land harder on a full party.
  const easy = firstFarm(w);
  const party = (easy ? EASY.bite : 1) * (1 + (easy ? EASY.party : 0.2) * Math.max(0, w.players.length - 1));
  return party * (1 + 0.45 * w.stage.threat + w.stage.index) * (1 + 0.08 * (w.night - 1));
}

export function bossHpFactor(w: World): number {
  const easy = firstFarm(w);
  return (easy ? EASY.bossHp : 1) * (1 + (easy ? EASY.bossCrowd : 1.75) * Math.max(0, w.players.length - 1)) * (1 + 0.13 * (w.night - 1));
}

export function spawnEnemy(w: World, kind: EnemyKind, x: number, y: number, o: SpawnOptions = {}): Enemy | null {
  if (w.enemyRoom <= 0) return null;
  const def = ENEMIES[kind];
  const boss = def.cost === 0;
  const elite = o.elite ?? false;
  const awakened = o.awakened ?? elite;
  const scale = (o.scale ?? 1) * (elite ? 1.45 : 1);
  const toughness = boss
    ? bossHpFactor(w)
    : hpFactor(w) * (awakened ? 1.4 : 1) * (elite ? 3.6 : 1);
  const maxHp = Math.max(1, Math.round(def.hp * toughness * (o.hpScale ?? 1)));
  const bite = elite ? 1.25 : 1;
  const e: Enemy = {
    id: w.id(), kind, x, y, vx: 0, vy: 0, kx: 0, ky: 0, aim: 0, radius: def.radius * scale, scale, hp: maxHp, maxHp,
    shield: 0, maxShield: 0, damage: def.damage * damageFactor(w) * bite, speed: def.speed * (1 + Math.min(0.25, 0.018 * w.stage.threat)),
    action: 'move', actionT: 0, awakened, elite, boss, affixes: o.affixes ?? [], phase: 0, targetId: 0, slow: 0,
    slowT: 0, stunT: 0, sinceHurt: 10, bleeds: [], tauntedBy: 0, tauntT: 0, hitBy: [], dead: false,
    mem: {
      // A little stagger so a group that arrives together does not attack together.
      cd: w.rng.range(0.2, 1.1), cast: 0, n: 0, x: 0, y: 0, side: w.rng.chance(0.5) ? 1 : -1, hits: 0, bumped: 0,
      seed: w.rng.range(0, Math.PI * 2), affixT: 1.5, stunGuard: 0, bleedT: 0, leader: 0
    }
  };
  if (e.affixes.includes('warded')) {
    e.maxShield = Math.round(maxHp * 0.35);
    e.shield = e.maxShield;
  }
  if (kind === 'crow' && awakened && !elite) joinFlock(w, e);
  w.enemies.push(e);
  w.gridAdd(e);
  return e;
}

/** Awakened crows that arrive on the same tick are one flock; the first is its leader. */
function joinFlock(w: World, e: Enemy): void {
  if (w.mem.flockTick === w.tick && w.mem.flockCount < FLOCK_SIZE) {
    w.mem.flockCount += 1;
    e.mem.leader = w.mem.flockLeader;
    e.maxShield = Math.round(e.maxHp * 1.5);
    e.shield = e.maxShield;
    return;
  }
  w.mem.flockTick = w.tick;
  w.mem.flockCount = 1;
  w.mem.flockLeader = e.id;
  e.mem.leader = e.id;
  e.scale *= 1.45;
  e.radius *= 1.45;
  e.maxHp = Math.round(e.maxHp * 2);
  e.hp = e.maxHp;
}
