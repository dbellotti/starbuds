import { CLASSES, DASH_SPEED, TICK_DT, moveCircle } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import { stunEnemy, tauntEnemy } from '../enemies';
import { spawnProjectile } from '../projectiles';
import type { Enemy, HitVia, Player } from '../types';
import type { World } from '../world';
import { spawnZone } from '../zones';
import { TrailClock, angleOff, area, attackRate, blast, has, power, wallBody } from './common';

const DEF = CLASSES.frog;
const RUSH_TIME = 0.4;
const COMBO_WINDOW = 1.1;
/** Quick, quick, heavy. Averages out to the listed cooldown. */
const COMBO_BEAT = [0.85, 0.95, 1.2];

const reachMul = (p: Player): number => area(p) * (1 + p.stats.pierce * 0.12);

/** Returns the combo step (0..2) and starts the cooldown for it. */
export function frogPrimary(w: World, p: Player): number {
  const combo = (p.mem.comboT ?? 0) > 0 ? (p.mem.combo ?? 0) : 0;
  const interval = (DEF.primary.cooldown * COMBO_BEAT[combo]) / attackRate(p);
  p.primaryCd = Math.max(p.primaryCd, -TICK_DT) + interval;
  p.mem.combo = (combo + 1) % 3;
  p.mem.comboT = COMBO_WINDOW;
  swing(w, p, combo, p.aim, 1);
  if (p.stats.projectiles > 0) {
    p.mem.ghosts = p.stats.projectiles;
    p.mem.ghostGap = interval / (p.stats.projectiles + 1);
    p.mem.ghostT = p.mem.ghostGap;
    p.mem.ghostCombo = combo;
  }
  return combo;
}

function swing(w: World, p: Player, combo: number, aim: number, scale: number): void {
  const damage = DEF.primary.damage * power(p) * scale;
  const reach = 70 * reachMul(p);
  if (combo === 2 || has(p, 'frog.quake.5')) {
    slam(w, p, p.x + Math.cos(aim) * 38, p.y + Math.sin(aim) * 38, 62 * reachMul(p), damage * 2, combo === 2, 'primary');
    return;
  }
  w.fx('spear', p.x, p.y, reach, p.id, p.x + Math.cos(aim) * reach, p.y + Math.sin(aim) * reach);
  for (const e of w.enemiesIn(p.x, p.y, reach)) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    // Point-blank always connects; otherwise a wide 150 degree sweep.
    if (d > e.radius + 16 && angleOff(Math.atan2(e.y - p.y, e.x - p.x), aim) > 1.3 + e.radius / d) continue;
    damageEnemy(w, e, damage, { source: p.id, via: 'primary', knockback: 120 });
  }
}

function slam(
  w: World, p: Player, x: number, y: number, r: number, damage: number, third: boolean, via: HitVia
): void {
  w.fx('slam', x, y, r, p.id);
  const hit = blast(w, p, x, y, r, damage, via, { knockback: 250, fromX: p.x, fromY: p.y });
  if (has(p, 'frog.quake.4')) for (const e of hit) stunEnemy(e, 0.6);
  if (has(p, 'frog.quake.1') && via === 'primary') {
    w.fx('shockwave', x, y, r * 1.9, p.id);
    blast(w, p, x, y, r * 1.9, damage * 0.6, 'proc', { knockback: 90 });
  }
  if (third && has(p, 'frog.ironhide.4')) {
    const loud = 170 * area(p);
    w.fx('taunt', p.x, p.y, loud, p.id);
    for (const e of w.enemiesIn(p.x, p.y, loud)) tauntEnemy(e, p.id, 3);
  }
}

/** Immovable's answer to a killing blow. */
export function revengeSlam(w: World, p: Player): void {
  slam(w, p, p.x, p.y, 125 * area(p), DEF.primary.damage * 3 * power(p), false, 'proc');
}

interface Rush {
  hit: Set<number>;
  carried: Enemy[];
  trail: TrailClock;
  sinceCrack: number;
}
const rushes = new WeakMap<Player, Rush>();

export function frogSecondary(w: World, p: Player): void {
  // Riding dashT keeps movement in the shared stepper, and makes the charge untouchable.
  p.dashT = RUSH_TIME;
  p.dashX = Math.cos(p.aim);
  p.dashY = Math.sin(p.aim);
  p.mem.rush = 1;
  rushes.set(p, { hit: new Set(), carried: [], trail: new TrailClock(0.5), sinceCrack: 99 });
}

/** Runs right after movement; `moved` is how far the frog actually got this tick. */
export function stepRush(w: World, p: Player, moved: number): void {
  const rush = rushes.get(p);
  if (!p.mem.rush || !rush) return;
  const r = 34 * area(p);
  const nx = p.x + p.dashX * 14;
  const ny = p.y + p.dashY * 14;
  for (const e of w.enemiesIn(nx, ny, r)) {
    if (rush.hit.has(e.id)) continue;
    rush.hit.add(e.id);
    damageEnemy(w, e, DEF.secondary.damage * power(p), { source: p.id, via: 'secondary', knockback: e.radius > 20 ? 150 : 0 });
    if (has(p, 'frog.ironhide.3')) {
      p.shield = Math.max(p.shield, p.stats.maxHp * 0.25);
      p.shieldT = 5;
    }
    if (e.dead && has(p, 'frog.frenzy.4')) p.secondaryCd = 0;
    if (!e.dead && !e.boss) rush.carried.push(e);
  }
  for (const e of rush.carried) {
    if (e.dead) continue;
    stunEnemy(e, 0.15);
    // Ease the passenger onto the spear tip instead of snapping.
    const tx = p.x + p.dashX * (20 + e.radius);
    const ty = p.y + p.dashY * (20 + e.radius);
    moveCircle(w.level, e, (tx - e.x) * 0.7, (ty - e.y) * 0.7, wallBody(e));
  }
  if (has(p, 'frog.quake.3')) {
    rush.sinceCrack += moved;
    if (rush.sinceCrack >= 34) {
      rush.sinceCrack = 0;
      crack(w, p, rush.trail);
    }
  }
  const wall = moved < DASH_SPEED * TICK_DT * 0.45;
  if (!wall && p.dashT > 0) return;
  p.mem.rush = 0;
  p.dashT = 0;
  const tipX = p.x + p.dashX * 24;
  const tipY = p.y + p.dashY * 24;
  w.fx(wall ? 'slam' : 'shockwave', tipX, tipY, 46 * area(p), p.id);
  for (const e of rush.carried) {
    if (e.dead) continue;
    if (wall) stunEnemy(e, 1.4);
    else {
      e.kx += p.dashX * 260 * p.stats.knockback;
      e.ky += p.dashY * 260 * p.stats.knockback;
    }
  }
  rushes.delete(p);
}

function crack(w: World, p: Player, trail: TrailClock): void {
  const r = 32 * area(p);
  spawnZone(w, {
    kind: 'cracked', hostile: false, owner: p.id, x: p.x, y: p.y, radius: r, life: 3, tickEvery: 0.1,
    onTick: (world, z) => {
      const damage = DEF.secondary.damage * 0.3 * power(p);
      for (const e of world.enemiesIn(z.x, z.y, r)) {
        if (trail.ready(world, e)) damageEnemy(world, e, damage, { source: p.id, via: 'proc' });
      }
    }
  });
}

export function frogUltimate(_w: World, p: Player): void {
  p.mem.herd = 4;
  p.mem.herdT = 0;
  p.mem.herdA = p.aim;
  p.mem.herdX = p.x;
  p.mem.herdY = p.y;
}

const LANE = 6;

/** Four ranks; a rank can only trample each enemy once, so the full stampede deals the listed damage. */
function rank(w: World, p: Player): void {
  const a = p.mem.herdA;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const gap = 30 * area(p);
  const hitIds: number[] = [];
  for (let i = 0; i < LANE; i += 1) {
    const side = (i - (LANE - 1) / 2) * gap;
    const back = 50 + w.rng.range(0, 26);
    spawnProjectile(w, {
      kind: 'herd', hostile: false, owner: p.id, x: p.mem.herdX - sin * side - cos * back,
      y: p.mem.herdY + cos * side - sin * back, vx: cos * 440, vy: sin * 440, radius: 17 * area(p),
      damage: (DEF.ultimate.damage / 4) * power(p), ttl: 1.25, pierce: 999, ghost: true, via: 'ultimate',
      knockback: 130, hitIds
    });
  }
}

export function stepFrog(w: World, p: Player): void {
  p.mem.comboT = Math.max(0, (p.mem.comboT ?? 0) - TICK_DT);
  if (p.mem.temper > 0) {
    p.mem.temperT -= TICK_DT;
    if (p.mem.temperT <= 0) p.mem.temper = 0;
  }
  if (p.mem.ghosts > 0) {
    p.mem.ghostT -= TICK_DT;
    while (p.mem.ghostT <= 0 && p.mem.ghosts > 0) {
      p.mem.ghosts -= 1;
      p.mem.ghostT += p.mem.ghostGap;
      swing(w, p, p.mem.ghostCombo, p.aim, 0.5);
    }
  }
  if (p.mem.herd > 0) {
    p.mem.herdT -= TICK_DT;
    if (p.mem.herdT <= 0) {
      p.mem.herd -= 1;
      p.mem.herdT += 0.2;
      rank(w, p);
    }
  }
}
