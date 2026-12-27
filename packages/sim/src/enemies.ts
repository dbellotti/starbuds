import { TICK_DT, clamp, moveCircle } from '@starbuds/shared';

import { damageEnemy } from './combat';
import { stepAffixes } from './enemies/affixes';
import { stepBoar, stepHusk, stepMoth, stepOwl } from './enemies/deep';
import { stepHarvester } from './enemies/harvester';
import { stepHeart } from './enemies/heart';
import { stepHowler } from './enemies/howler';
import { act, acquire, angleDiff, halt, interrupt, mindOf, walkRadius, type Target } from './enemies/kit';
import { stepCrow, stepFox, stepHawk, stepRaccoon, stepSkunk, stepWeasel } from './enemies/pack';
import type { Enemy, HitOptions } from './types';
import type { World } from './world';

export { onEnemyDeath } from './enemies/death';
export { spawnEnemy } from './enemies/spawn';
export type { SpawnOptions } from './enemies/spawn';
export { addBleed, slowEnemy, stunEnemy, tauntEnemy } from './enemies/status';

const FIELD_EVERY = 8;
const BLEED_EVERY = 0.5;

export function stepEnemies(w: World): void {
  const mind = mindOf(w);
  const living = w.livingPlayers();
  if (living.length > 0 && w.tick >= mind.nextField) {
    mind.nextField = w.tick + FIELD_EVERY;
    mind.field.compute(living);
  }
  mind.busy = 0;
  for (const e of w.enemies) {
    if (!e.boss && e.kind !== 'crow' && (e.action === 'windup' || e.action === 'attack')) mind.busy += 1;
  }
  mind.busyMax = 2 + living.length * 3 + w.stage.index * 3 + Math.floor(w.night / 2);

  const crowd = separate(w.enemies);
  // Spawns made during this loop wait for the next tick.
  const count = w.enemies.length;
  for (let i = 0; i < count; i += 1) {
    const e = w.enemies[i];
    if (e.dead) continue;
    tickStatus(w, e);
    if (e.dead) continue;
    if (e.stunT > 0) {
      if (e.action !== 'stunned') {
        interrupt(e);
        act(e, 'stunned');
      }
      halt(e, 0.5);
      e.stunT -= TICK_DT;
      if (e.stunT <= 0) act(e, 'move');
    } else {
      const t = acquire(w, e);
      if (t) think(w, e, t);
      else {
        halt(e);
        if (e.action === 'hidden') act(e, 'idle');
      }
    }
    if (e.dead) continue;
    if (e.affixes.length > 0 || e.maxShield > 0) stepAffixes(w, e);
    move(w, e, crowd.x[i], crowd.y[i]);
  }
}

function think(w: World, e: Enemy, t: Target): void {
  switch (e.kind) {
    case 'crow': return stepCrow(w, e, t);
    case 'fox': return stepFox(w, e, t);
    case 'skunk': return stepSkunk(w, e, t);
    case 'weasel': return stepWeasel(w, e, t);
    case 'raccoon': return stepRaccoon(w, e, t);
    case 'hawk': return stepHawk(w, e, t);
    case 'boar': return stepBoar(w, e, t);
    case 'moth': return stepMoth(w, e, t);
    case 'owl': return stepOwl(w, e, t);
    case 'husk': return stepHusk(w, e, t);
    case 'howler': return stepHowler(w, e, t);
    case 'harvester': return stepHarvester(w, e, t);
    case 'heart': return stepHeart(w, e, t);
  }
}

function tickStatus(w: World, e: Enemy): void {
  e.actionT += TICK_DT;
  e.sinceHurt += TICK_DT;
  // They think faster as the night goes on.
  e.mem.cd -= TICK_DT * (1 + 0.05 * w.stage.threat);
  if (e.mem.stunGuard > 0) e.mem.stunGuard -= TICK_DT;
  if (e.tauntT > 0) e.tauntT -= TICK_DT;
  if (e.slowT > 0) {
    e.slowT -= TICK_DT;
    if (e.slowT <= 0) e.slow = 0;
  }
  if (e.bleeds.length > 0 && e.action !== 'hidden') bleed(w, e);
}

/** Twice a second rather than every tick, so numbers stay readable and events stay few. */
function bleed(w: World, e: Enemy): void {
  e.mem.bleedT += TICK_DT;
  if (e.mem.bleedT < BLEED_EVERY) return;
  e.mem.bleedT -= BLEED_EVERY;
  const wounds = e.bleeds;
  for (const p of w.players) {
    let damage = 0;
    for (const b of wounds) if (b.owner === p.id) damage += b.dps * Math.min(BLEED_EVERY, b.t);
    if (damage > 0) damageEnemy(w, e, damage, { source: p.id, via: 'dot' });
    if (e.dead) return;
  }
  for (const b of wounds) b.t -= BLEED_EVERY;
  // Procs may have replaced the array while the damage landed.
  e.bleeds = e.bleeds.filter((b) => b.t > 0.001);
}

const KNOCKBACK_DECAY = 0.86;

function move(w: World, e: Enemy, sx: number, sy: number): void {
  const pace = 1 - (e.slowT > 0 ? e.slow : 0);
  const k = Math.hypot(e.kx, e.ky);
  if (k > 650) {
    e.kx *= 650 / k;
    e.ky *= 650 / k;
  }
  if (e.kind === 'heart') {
    e.kx = 0;
    e.ky = 0;
    return;
  }
  const committed = e.action === 'attack' || e.action === 'hidden';
  const dx = (e.vx * pace + e.kx) * TICK_DT + (committed ? 0 : sx);
  const dy = (e.vy * pace + e.ky) * TICK_DT + (committed ? 0 : sy);
  e.kx *= KNOCKBACK_DECAY;
  e.ky *= KNOCKBACK_DECAY;
  if (k < 4) {
    e.kx = 0;
    e.ky = 0;
  }
  if (dx === 0 && dy === 0) return;
  const x = e.x;
  const y = e.y;
  const hit = moveCircle(w.level, e, dx, dy, walkRadius(e));
  e.mem.bumped = hit && Math.hypot(e.x - x, e.y - y) < Math.hypot(dx, dy) * 0.55 ? 1 : 0;
}

/* ----- Crowd separation: a cell list in typed arrays, so 150 bodies cost next to nothing. ----- */

const CELL = 48;
const HASH = 1024;
const head = new Int32Array(HASH);
let link = new Int32Array(256);
let outX = new Float64Array(256);
let outY = new Float64Array(256);
const crowdOut = { x: outX, y: outY };
const MAX_SHOVE = 2.6;

const cellOf = (cx: number, cy: number): number => ((cx * 73) ^ (cy * 179)) & (HASH - 1);

function separate(enemies: Enemy[]): { x: Float64Array; y: Float64Array } {
  const n = enemies.length;
  if (n > link.length) {
    link = new Int32Array(n * 2);
    outX = new Float64Array(n * 2);
    outY = new Float64Array(n * 2);
    crowdOut.x = outX;
    crowdOut.y = outY;
  }
  head.fill(-1);
  for (let i = 0; i < n; i += 1) {
    outX[i] = 0;
    outY[i] = 0;
    const e = enemies[i];
    if (e.dead || e.action === 'hidden') continue;
    const cx = Math.floor(e.x / CELL);
    const cy = Math.floor(e.y / CELL);
    for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        for (let j = head[cellOf(gx, gy)]; j >= 0; j = link[j]) shove(enemies, i, j);
      }
    }
    const cell = cellOf(cx, cy);
    link[i] = head[cell];
    head[cell] = i;
  }
  for (let i = 0; i < n; i += 1) {
    outX[i] = clamp(outX[i], -MAX_SHOVE, MAX_SHOVE);
    outY[i] = clamp(outY[i], -MAX_SHOVE, MAX_SHOVE);
  }
  return crowdOut;
}

function shove(enemies: Enemy[], i: number, j: number): void {
  const a = enemies[i];
  const b = enemies[j];
  let dx = a.x - b.x;
  let dy = a.y - b.y;
  const want = (a.radius + b.radius) * 0.95;
  const d2 = dx * dx + dy * dy;
  if (d2 >= want * want) return;
  let d = Math.sqrt(d2);
  if (d < 0.01) {
    // Exactly stacked: part along a direction that depends only on the ids.
    dx = Math.cos(a.id * 2.4);
    dy = Math.sin(a.id * 2.4);
    d = 1;
  }
  const push = (want - d) * 0.35;
  const ma = a.radius * a.radius;
  const mb = b.radius * b.radius;
  const share = mb / (ma + mb);
  outX[i] += (dx / d) * push * share;
  outY[i] += (dy / d) * push * share;
  outX[j] -= (dx / d) * push * (1 - share);
  outY[j] -= (dy / d) * push * (1 - share);
}

/* ----- Incoming damage ----- */

const ARTERIAL_STACKS = 5;

/** Boar armour, bleed vulnerability (bat.rend.3), the Heart's shell. Returns adjusted damage. */
export function scaleIncoming(w: World, e: Enemy, amount: number, o: HitOptions): number {
  let out = amount;
  if (e.bleeds.length >= ARTERIAL_STACKS && w.players.some((p) => (p.build.get('bat.rend.3') ?? 0) > 0)) out *= 1.25;
  if (e.kind === 'boar' && e.awakened && e.action !== 'stunned' && o.via !== 'dot') {
    const from = w.player(o.source);
    const x = o.fromX ?? from?.x;
    const y = o.fromY ?? from?.y;
    if (x !== undefined && y !== undefined && Math.abs(angleDiff(Math.atan2(y - e.y, x - e.x), e.aim)) < 1.05) out *= 0.3;
  }
  // The shell gapes while it recovers: that is the window to unload into.
  if (e.kind === 'heart') out *= e.action === 'recover' ? 1.3 : 0.9;
  return out;
}

