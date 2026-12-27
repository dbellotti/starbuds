import { CLASSES, TICK_DT } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import { slowEnemy } from '../enemies';
import { spawnPickup } from '../pickups';
import type { Enemy, HitOptions, Player } from '../types';
import type { World } from '../world';
import { spawnZone } from '../zones';
import { redMoon } from './bat';
import { TrailClock, area, blast, has, power, stacks } from './common';
import { healPlayer, leech, ultNeeded } from './health';
import { dropMeteor } from './hen';

export const BERRY_HEAL = 15;

/** Foretold: the first real hit on each enemy is a crit. Asked only when a crit would otherwise be rolled. */
export function firstBlood(p: Player, e: Enemy): boolean {
  if (!has(p, 'hen.foresight.5') || e.hitBy.includes(p.id)) return false;
  e.hitBy.push(p.id);
  return true;
}

/** Runs before the enemy's death is checked, so a target may already be at or below 0 HP. */
export function onPlayerHit(w: World, p: Player, e: Enemy, dealt: number, crit: boolean, o: HitOptions): void {
  // An ultimate never pays for the next one.
  if (o.via !== 'ultimate' && p.ult < 1) p.ult = Math.min(1, p.ult + (dealt * p.stats.cooldown) / ultNeeded(p));
  // The one rule that keeps silly builds finite: procs never proc.
  if (o.via === 'proc' || o.via === 'dot') return;

  leech(w, p, dealt);
  if (has(p, 'frog.frenzy.1')) {
    p.mem.temper = Math.min(10, (p.mem.temper ?? 0) + 1);
    p.mem.temperT = 3;
  }
  const frost = stacks(p, 'frost-breath');
  if (frost > 0 && w.rng.chance(0.15 * frost)) slowEnemy(e, 0.4, 2);
  const hive = stacks(p, 'chain-mind');
  if (hive > 0) share(w, p, e, dealt * 0.25 * hive);
  if (crit) onCrit(w, p, e, dealt);
}

function share(w: World, p: Player, e: Enemy, amount: number): void {
  const seen = [e.id];
  for (let i = 0; i < 3; i += 1) {
    const next = w.nearestEnemy(e.x, e.y, 130, seen);
    if (!next) return;
    seen.push(next.id);
    w.fx('arc', e.x, e.y, 0, p.id, next.x, next.y);
    damageEnemy(w, next, amount, { source: p.id, via: 'proc', crit: false });
  }
}

function onCrit(w: World, p: Player, e: Enemy, dealt: number): void {
  if (has(p, 'hen.foresight.4')) p.secondaryCd = Math.max(0, p.secondaryCd - 0.4);
  if (has(p, 'bat.fortune.2') && w.rng.chance(0.1)) spawnPickup(w, 'xp', e.x, e.y, 1);
  if (has(p, 'bat.fortune.3') && w.rng.chance(0.25)) {
    w.fx('claw', e.x, e.y, e.radius * 1.6, p.id);
    damageEnemy(w, e, dealt * 0.5, { source: p.id, via: 'proc', crit: false });
  }
  if (!has(p, 'bat.fortune.5')) return;
  p.mem.jackpot = (p.mem.jackpot ?? 0) + 1;
  if (p.mem.jackpot % 7 !== 0) return;
  // Top the hit up to 777% of its un-crit damage, still shown as a crit.
  const plain = dealt / p.stats.critDamage;
  const extra = plain * Math.max(0, 7.77 - p.stats.critDamage);
  w.fx('explosion', e.x, e.y, 34, p.id);
  damageEnemy(w, e, extra / p.stats.critDamage, { source: p.id, via: 'proc', crit: true });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- part of the hook's contract with combat.ts
export function onPlayerKill(w: World, p: Player, e: Enemy, _o: HitOptions): void {
  if (has(p, 'frog.frenzy.3')) healPlayer(w, p, 2);
  const volatile = stacks(p, 'volatile');
  if (volatile > 0 && w.rng.chance(0.2 * volatile)) {
    // A short fuse turns a chain of these into a ripple rather than a stack overflow.
    const r = 72 * area(p);
    spawnZone(w, {
      kind: 'corpse-bomb', hostile: false, owner: p.id, x: e.x, y: e.y, radius: r, life: 0.2,
      onEnd: (world, z) => {
        world.fx('explosion', z.x, z.y, r, p.id);
        blast(world, p, z.x, z.y, r, 40 * power(p), 'proc', { knockback: 120 });
      }
    });
  }
  if (e.bleeds.length > 0) redMoon(w, e);
  for (const mate of w.players) {
    if (has(mate, 'snake.harvest.1') && w.rng.chance(0.04 * mate.stats.luck)) {
      spawnPickup(w, 'berry', e.x, e.y, BERRY_HEAL);
    }
  }
}

/** Hot Coals: patches dropped along the dash, sharing one burn clock. */
const coals = new WeakMap<Player, TrailClock>();

export function startCoals(w: World, p: Player): void {
  if (!has(p, 'hot-coals')) return;
  coals.set(p, new TrailClock(0.5));
  p.mem.coalsAt = 0;
}

export function stepCoals(w: World, p: Player, moved: number): void {
  const clock = coals.get(p);
  if (!clock) return;
  p.mem.coalsAt -= moved;
  if (p.mem.coalsAt <= 0) {
    p.mem.coalsAt += 30;
    const r = 28 * area(p);
    spawnZone(w, {
      kind: 'fire', hostile: false, owner: p.id, x: p.x, y: p.y, radius: r, life: 3, tickEvery: 0.1,
      onTick: (world, z) => {
        const damage = 12 * stacks(p, 'hot-coals') * power(p);
        for (const e of world.enemiesIn(z.x, z.y, r)) {
          if (clock.ready(world, e)) damageEnemy(world, e, damage, { source: p.id, via: 'dot' });
        }
      }
    });
  }
  if (p.dashT <= 0) coals.delete(p);
}

/** Mutations that act on their own clock. */
export function stepTimers(w: World, p: Player): void {
  const debt = stacks(p, 'time-debt');
  if (debt > 0) {
    p.mem.debtT = (p.mem.debtT ?? 3) - TICK_DT;
    if (p.mem.debtT <= 0) {
      p.mem.debtT = 20 / debt;
      timeBubble(w, p);
    }
  }
  const falls = stacks(p, 'second-meteor');
  if (falls > 0) {
    p.mem.fallT = Math.max(0, (p.mem.fallT ?? 2) - TICK_DT);
    if (p.mem.fallT <= 0) {
      const seen: number[] = [];
      for (let i = 0; i < falls; i += 1) {
        const e = w.nearestEnemy(p.x, p.y, 420, seen) ?? (i > 0 ? w.nearestEnemy(p.x, p.y, 420) : null);
        if (!e) return;
        seen.push(e.id);
        dropMeteor(w, p, e.x, e.y, 180 * power(p), 64 * area(p), 'proc');
      }
      p.mem.fallT = 10;
    }
  }
}

function timeBubble(w: World, p: Player): void {
  const r = 165 * area(p);
  w.fx('nova', p.x, p.y, r, p.id);
  spawnZone(w, {
    kind: 'time-bubble', hostile: false, owner: p.id, x: p.x, y: p.y, radius: r, life: 3,
    onStep: (world, z) => {
      z.x = p.x;
      z.y = p.y;
      for (const e of world.enemiesIn(z.x, z.y, r)) slowEnemy(e, 0.6, 0.2);
      for (const shot of world.projectiles) {
        if (!shot.hostile || shot.dead || (shot.x - z.x) ** 2 + (shot.y - z.y) ** 2 > r * r) continue;
        // Give back 60% of the step it just took.
        shot.x -= shot.vx * TICK_DT * 0.6;
        shot.y -= shot.vy * TICK_DT * 0.6;
        shot.ttl += TICK_DT * 0.6;
      }
    }
  });
}

/** Warden's Shared Table: is this hero standing in a dome whose owner has it? */
export function inSharedDome(w: World, p: Player): boolean {
  for (const z of w.zones) {
    if (z.kind !== 'dome' || z.dead || (z.x - p.x) ** 2 + (z.y - p.y) ** 2 > z.radius ** 2) continue;
    const owner = w.player(z.owner);
    if (owner && has(owner, 'snake.harvest.3')) return true;
  }
  return false;
}

export const boulderDamage = (p: Player): number => CLASSES.snake.primary.damage * 0.6 * power(p);
