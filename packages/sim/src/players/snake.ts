import { CLASSES, TICK_DT } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import { stunEnemy } from '../enemies';
import { spawnProjectile } from '../projectiles';
import type { Player, Projectile, Zone } from '../types';
import type { World } from '../world';
import { inZone, spawnZone } from '../zones';
import { aimPoint, arc, area, blast, has, power, pullIn } from './common';
import { healPlayer } from './health';

const DEF = CLASSES.snake;

export function snakePrimary(w: World, p: Player): void {
  const to = aimPoint(p, 270);
  p.mem.slams = (p.mem.slams ?? 0) + 1;
  const hole = has(p, 'snake.gravity.5') && p.mem.slams % 5 === 0;
  slamAt(w, p, to.x, to.y, hole);
  const extra = p.stats.projectiles;
  for (let i = 0; i < extra; i += 1) {
    // Extra debris brackets the cursor, overlapping the main slam.
    const a = p.aim + Math.PI / 2 + (i / Math.max(1, extra)) * Math.PI * 2;
    slamAt(w, p, to.x + Math.cos(a) * 46, to.y + Math.sin(a) * 46, false);
  }
}

function slamAt(w: World, p: Player, x: number, y: number, hole: boolean): void {
  const flight = 0.3;
  const r = 56 * area(p) * (1 + p.stats.pierce * 0.12);
  const heavy = has(p, 'snake.gravity.1');
  let t = 0;
  spawnProjectile(w, {
    kind: 'boulder', hostile: false, owner: p.id, x: p.x, y: p.y, vx: (x - p.x) / flight, vy: (y - p.y) / flight,
    radius: 13, damage: 0, ttl: flight, collides: false, ghost: true, via: 'primary',
    onStep: (world, shot) => {
      t += TICK_DT;
      shot.z = 8 + arc(t / flight) * 64;
      if (heavy) pullIn(world, x, y, r * 1.7, 200);
    },
    onEnd: (world) => landSlam(world, p, x, y, r, hole)
  });
}

function landSlam(w: World, p: Player, x: number, y: number, r: number, hole: boolean): void {
  const damage = DEF.primary.damage * power(p);
  w.fx('boulder-impact', x, y, r, p.id);
  const deep = has(p, 'snake.gravity.4');
  for (const e of w.enemiesIn(x, y, r)) {
    const centre = deep && Math.hypot(e.x - x, e.y - y) < r * 0.5 + e.radius * 0.5;
    damageEnemy(w, e, damage * (centre ? 1.6 : 1), { source: p.id, via: 'primary', knockback: 130, fromX: x, fromY: y });
    if (e.dead && has(p, 'snake.harvest.4')) sprout(w, p, e.x, e.y);
  }
  if (hole) {
    blackHole(w, p, x, y, 85 * area(p), 2, 150, damage * 1.5);
  }
}

function blackHole(
  w: World, p: Player, x: number, y: number, r: number, life: number, speed: number, damage: number, ultimate = false
): void {
  spawnZone(w, {
    kind: 'black-hole', hostile: false, owner: p.id, x, y, radius: r, life,
    onStep: (world) => pullIn(world, x, y, r, speed),
    onEnd: (world) => {
      world.fx('collapse', x, y, r, p.id);
      blast(world, p, x, y, r, damage, ultimate ? 'ultimate' : 'proc', { knockback: 200 });
    }
  });
}

export function snakeUltimate(w: World, p: Player): void {
  const to = aimPoint(p, 300);
  blackHole(w, p, to.x, to.y, 190 * area(p), 3.5, 175, DEF.ultimate.damage * power(p), true);
}

const MAX_SPORES = 8;

function sprout(w: World, p: Player, x: number, y: number): void {
  let count = 0;
  for (const z of w.zones) if (z.kind === 'spores' && z.owner === p.id && !z.dead) count += 1;
  if (count >= MAX_SPORES) return;
  const r = 52 * area(p);
  const damage = DEF.primary.damage * 0.25 * power(p);
  spawnZone(w, {
    kind: 'spores', hostile: false, owner: p.id, x, y, radius: r, life: 3, tickEvery: 0.5,
    onTick: (world) => blast(world, p, x, y, r, damage, 'dot')
  });
}

export function snakeSecondary(w: World, p: Player, echo: boolean): void {
  const r = 98 * area(p);
  const at = echo ? aimPoint(p, 240) : p;
  const shocks = has(p, 'snake.rampart.4');
  let pulse = 0;
  spawnZone(w, {
    kind: 'dome', hostile: false, owner: p.id, x: at.x, y: at.y, radius: r,
    life: has(p, 'snake.rampart.1') ? 6 : 4, tickEvery: 0.5,
    onStep: (world, z) => {
      if (!echo && has(p, 'snake.rampart.5') && p.status === 'alive') {
        z.x = p.x;
        z.y = p.y;
      }
      stopShots(world, p, z);
    },
    onTick: (world, z) => {
      for (const mate of world.livingPlayers()) if (inZone(z, mate.x, mate.y)) healPlayer(world, mate, 2.5);
      pulse += 1;
      if (!shocks || pulse % 2 !== 0) return;
      world.fx('nova', z.x, z.y, r, p.id);
      blast(world, p, z.x, z.y, r, DEF.primary.damage * 0.6 * power(p), 'proc', { knockback: 260 });
    }
  });
}

function stopShots(w: World, p: Player, z: Zone): void {
  const reflect = has(p, 'snake.rampart.2');
  const count = w.projectiles.length;
  for (let i = 0; i < count; i += 1) {
    const shot = w.projectiles[i];
    if (!shot.hostile || shot.dead || !inZone(z, shot.x, shot.y, shot.radius)) continue;
    // Marked dead directly: a stopped lob must not go off where it was caught.
    shot.dead = true;
    if (reflect) sendBack(w, p, shot);
    else w.fx('bolt-hit', shot.x, shot.y, shot.radius, p.id);
  }
}

function sendBack(w: World, p: Player, shot: Projectile): void {
  const target = w.enemy(shot.owner) ?? w.nearestEnemy(shot.x, shot.y, 400);
  const speed = Math.max(320, Math.hypot(shot.vx, shot.vy) * 1.3);
  const a = target ? Math.atan2(target.y - shot.y, target.x - shot.x) : Math.atan2(-shot.vy, -shot.vx);
  w.fx('reflect', shot.x, shot.y, shot.radius, p.id);
  spawnProjectile(w, {
    kind: shot.kind, hostile: false, owner: p.id, x: shot.x, y: shot.y, vx: Math.cos(a) * speed,
    vy: Math.sin(a) * speed, radius: Math.max(7, shot.radius), damage: shot.damage * 3, ttl: 1.6, z: 12, via: 'proc',
    knockback: 120
  });
}

/** Sidewind: bowl over anything small in the way. */
export function stepSidewind(w: World, p: Player): void {
  for (const e of w.enemiesIn(p.x, p.y, 26)) {
    if (e.boss || e.radius > 14 || (e.mem.tipped ?? -9) > w.time - 0.6) continue;
    e.mem.tipped = w.time;
    stunEnemy(e, 0.8);
    const side = (e.x - p.x) * -p.dashY + (e.y - p.y) * p.dashX >= 0 ? 1 : -1;
    e.kx += (-p.dashY * side + p.dashX * 0.6) * 190;
    e.ky += (p.dashX * side + p.dashY * 0.6) * 190;
  }
}
