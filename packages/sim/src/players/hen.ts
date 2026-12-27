import { CLASSES, TICK_DT } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import { spawnProjectile } from '../projectiles';
import type { Enemy, Player, Projectile } from '../types';
import type { World } from '../world';
import { spawnZone } from '../zones';
import { aimPoint, arc, area, blast, has, power, pullIn } from './common';

const DEF = CLASSES.hen;
const BOLT_SPEED = 480;

/** Chicks fire these too, as procs, once Mother of Stars is taken. */
export function fireBolt(w: World, p: Player, x: number, y: number, angle: number, scale: number, chick: boolean): void {
  const counter = chick ? 'chickBolts' : 'bolts';
  const copies = !chick || has(p, 'hen.brood.5');
  let thunder = false;
  if (copies && has(p, 'hen.storm.3')) {
    p.mem[counter] = (p.mem[counter] ?? 0) + 1;
    thunder = p.mem[counter] % 8 === 0;
  }
  const base = DEF.primary.damage * power(p) * scale;
  spawnProjectile(w, {
    kind: thunder ? 'thunderbolt' : chick ? 'chick-bolt' : 'bolt', hostile: false, owner: p.id,
    x: x + Math.cos(angle) * 12, y: y + Math.sin(angle) * 12,
    vx: Math.cos(angle) * BOLT_SPEED, vy: Math.sin(angle) * BOLT_SPEED,
    radius: thunder ? 11 : chick ? 5 : 7, damage: base * (thunder ? 3 : 1), ttl: 0.85, z: 12,
    pierce: copies ? p.stats.pierce : 0, knockback: thunder ? 150 : 55,
    via: chick ? 'proc' : 'primary', crit: copies ? undefined : false,
    onHit: (world, shot, target) => boltHit(world, p, shot, target as Enemy, thunder, chick)
  });
}

function boltHit(w: World, p: Player, shot: Projectile, target: Enemy, thunder: boolean, chick: boolean): void {
  if (thunder) {
    const r = 48 * area(p);
    w.fx('thunder', target.x, target.y, r, p.id);
    for (const e of w.enemiesIn(target.x, target.y, r)) {
      if (e !== target) damageEnemy(w, e, shot.damage, { source: p.id, via: 'proc', knockback: 90, fromX: target.x, fromY: target.y });
    }
  } else {
    w.fx('bolt-hit', shot.x, shot.y, 0, p.id);
  }
  if (chick || !has(p, 'hen.storm.1')) return;
  const jumps = has(p, 'hen.storm.2') ? 2 : 1;
  const seen = [target.id];
  let from: Enemy = target;
  for (let i = 0; i < jumps; i += 1) {
    const next = w.nearestEnemy(from.x, from.y, 125, seen);
    if (!next) break;
    seen.push(next.id);
    w.fx('arc', from.x, from.y, 0, p.id, next.x, next.y);
    damageEnemy(w, next, shot.damage * 0.4, { source: p.id, via: 'proc' });
    from = next;
  }
}

export function henPrimary(w: World, p: Player): void {
  const n = 1 + p.stats.projectiles;
  for (let i = 0; i < n; i += 1) fireBolt(w, p, p.x, p.y, p.aim + (i - (n - 1) / 2) * 0.13, 1, false);
}

export function henSecondary(w: World, p: Player): void {
  const to = aimPoint(p, 290);
  const flight = 0.26 + Math.hypot(to.x - p.x, to.y - p.y) / 1500;
  let t = 0;
  spawnProjectile(w, {
    kind: 'egg', hostile: false, owner: p.id, x: p.x, y: p.y, vx: (to.x - p.x) / flight, vy: (to.y - p.y) / flight,
    radius: 9, damage: 0, ttl: flight, collides: false, ghost: true, via: 'secondary',
    onStep: (_w, shot) => {
      t += TICK_DT;
      shot.z = 10 + arc(t / flight) * 46;
    },
    onEnd: (world) => openEgg(world, p, to.x, to.y)
  });
}

function openEgg(w: World, p: Player, x: number, y: number): void {
  const r = 95 * area(p);
  const yolk = has(p, 'hen.storm.4');
  const damage = DEF.secondary.damage * power(p);
  spawnZone(w, {
    kind: 'gravity', hostile: false, owner: p.id, x, y, radius: r, life: 1,
    onStep: (world) => pullIn(world, x, y, r, 150),
    tickEvery: yolk ? 0.25 : undefined,
    onTick: (world) => {
      for (const e of blast(world, p, x, y, r, damage * 0.2, 'proc')) world.fx('arc', x, y, 0, p.id, e.x, e.y);
    },
    onEnd: (world) => {
      world.fx('egg-burst', x, y, r, p.id);
      blast(world, p, x, y, r, damage, 'secondary', { knockback: 210 });
      if (has(p, 'hen.brood.4')) scramble(world, p, x, y, damage * 0.35);
    }
  });
}

function scramble(w: World, p: Player, x: number, y: number, damage: number): void {
  const spin = w.rng.range(0, Math.PI * 2);
  for (let i = 0; i < 5; i += 1) {
    const a = spin + (i / 5) * Math.PI * 2;
    spawnProjectile(w, {
      kind: 'homing-egg', hostile: false, owner: p.id, x, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260,
      radius: 8, damage, ttl: 2.2, z: 10, ghost: true, via: 'proc', knockback: 80,
      onStep: (world, shot) => steer(world, shot, 0.22, 300),
      onHit: (world, shot) => world.fx('bolt-hit', shot.x, shot.y, 0, p.id)
    });
  }
}

/** Bends a shot toward the nearest enemy it has not touched yet. */
export function steer(w: World, shot: Projectile, turn: number, speed: number): void {
  const e = w.nearestEnemy(shot.x, shot.y, 280, shot.hitIds);
  if (!e) return;
  const d = Math.hypot(e.x - shot.x, e.y - shot.y) || 1;
  shot.vx += (((e.x - shot.x) / d) * speed - shot.vx) * turn;
  shot.vy += (((e.y - shot.y) / d) * speed - shot.vy) * turn;
}

export function henUltimate(_w: World, p: Player): void {
  p.mem.sky = 12;
  p.mem.skyT = 0;
}

export function stepHen(w: World, p: Player): void {
  if (p.mem.sky > 0) {
    p.mem.skyT -= TICK_DT;
    while (p.mem.skyT <= 0 && p.mem.sky > 0) {
      p.mem.sky -= 1;
      p.mem.skyT += 2.5 / 12;
      skyfall(w, p);
    }
  }
  if (has(p, 'hen.storm.5')) stepStorm(w, p);
}

function skyfall(w: World, p: Player): void {
  const c = aimPoint(p, 340);
  const spread = 125 * area(p);
  const targets = w.enemiesIn(c.x, c.y, spread);
  let { x, y } = c;
  // Mostly honest meteors: two in three pick a victim, the rest pick a spot.
  if (targets.length > 0 && w.rng.chance(0.67)) {
    const e = w.rng.pick(targets);
    x = e.x;
    y = e.y;
  } else {
    const a = w.rng.range(0, Math.PI * 2);
    const d = Math.sqrt(w.rng.next()) * spread;
    x += Math.cos(a) * d;
    y += Math.sin(a) * d;
  }
  dropMeteor(w, p, x, y, DEF.ultimate.damage * power(p), 58 * area(p), 'ultimate');
}

export function dropMeteor(
  w: World, p: Player, x: number, y: number, damage: number, r: number, via: 'ultimate' | 'proc'
): void {
  const fall = 0.36;
  let t = 0;
  spawnProjectile(w, {
    kind: 'meteor', hostile: false, owner: p.id, x: x - 60, y: y - 60, vx: 60 / fall, vy: 60 / fall, radius: r * 0.35,
    damage: 0, ttl: fall, z: 260, collides: false, ghost: true, via,
    onStep: (_w, shot) => {
      t += TICK_DT;
      shot.z = Math.max(0, 260 * (1 - t / fall));
    },
    onEnd: (world) => {
      world.fx('meteor-impact', x, y, r, p.id);
      blast(world, p, x, y, r, damage, via, { knockback: 190 });
    }
  });
}

function stepStorm(w: World, p: Player): void {
  const r = 175 * area(p);
  let z = w.zones.find((zone) => zone.kind === 'storm' && zone.owner === p.id && !zone.dead);
  if (!z) z = spawnZone(w, { kind: 'storm', hostile: false, owner: p.id, x: p.x, y: p.y, radius: r, life: 4 });
  z.x = p.x;
  z.y = p.y;
  z.radius = r;
  if (z.t > 2) z.t -= 1; // Never expires while its owner stands.
  p.mem.stormT = (p.mem.stormT ?? 0) - TICK_DT;
  if (p.mem.stormT > 0) return;
  p.mem.stormT += 1 / 3;
  const near = w.enemiesIn(p.x, p.y, r);
  if (near.length === 0) return;
  const e = w.rng.pick(near);
  w.fx('thunder', e.x, e.y, 20, p.id);
  damageEnemy(w, e, DEF.primary.damage * power(p), { source: p.id, via: 'proc' });
}
