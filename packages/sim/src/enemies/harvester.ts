import { TICK_DT } from '@starbuds/shared';

import type { Enemy } from '../types';
import type { World } from '../world';
import { begin, betweenPatterns, choose, enterPhase, next, rest } from './boss-kit';
import { act, halt, hazard, lob, mindOf, puddle, ram, shoot, strike, telegraph, type Target } from './kit';

const MOW = 1;
const BLADES = 2;
const BALES = 3;
const THRESH = 4;
const FAN = 5;

const MOW_SPEED = 470;
const MOW_LENGTH = 470;
const MOW_WIDTH = 78;

/** Big, slow to turn, terrible in a straight line. Bait the mow into a wall to stall it. */
export function stepHarvester(w: World, e: Enemy, t: Target): void {
  e.mem.t += TICK_DT;
  if (e.phase === 0 && e.hp <= e.maxHp * 0.5) {
    enterPhase(w, e, 1, 1.1);
    return;
  }
  switch (e.mem.pat) {
    case MOW:
      mow(w, e, t);
      return;
    case BLADES:
      blades(w, e);
      return;
    case BALES:
      bales(w, e, t);
      return;
    case THRESH:
      thresh(w, e);
      return;
    case FAN:
      fan(w, e, t);
      return;
    default:
      if (!betweenPatterns(w, e, t, 0.9, e.speed * 1.25)) return;
      // Standing at its feet is answered by the thresher; distance by everything else.
      begin(w, e, choose(w, e, [
        [MOW, 3], [BLADES, 2.2], [BALES, 2.2], [THRESH, t.d < 140 ? 5 : 0.1], [FAN, e.phase > 0 ? 2.4 : 1]
      ]));
  }
}

function mow(w: World, e: Enemy, t: Target): void {
  if (e.mem.step === 0) {
    act(e, 'windup');
    e.aim = t.angle;
    const reach = mindOf(w).field.clearRun(e.x, e.y, e.aim, MOW_LENGTH, 11);
    e.mem.reach = reach;
    e.mem.wait = e.mem.n === 0 ? 0.9 : 0.65;
    e.mem.x = e.x;
    e.mem.y = e.y;
    e.mem.hits = 0;
    telegraph(w, e, 'warn-line', e.x, e.y, e.mem.wait, { angle: e.aim, length: reach + 38, width: MOW_WIDTH });
    next(e, 1);
  } else if (e.mem.step === 1) {
    halt(e);
    if (e.mem.t < e.mem.wait) return;
    act(e, 'attack');
    next(e, 2);
  } else {
    e.vx = Math.cos(e.aim) * MOW_SPEED;
    e.vy = Math.sin(e.aim) * MOW_SPEED;
    ram(w, e, MOW_WIDTH / 2, 1);
    const bumped = e.mem.bumped > 0 && e.mem.t > 0.1;
    if (!bumped && e.mem.t < MOW_LENGTH / MOW_SPEED) return;
    e.vx = 0;
    e.vy = 0;
    const length = Math.hypot(e.x - e.mem.x, e.y - e.mem.y);
    if (e.phase > 0 && length > 40) {
      puddle(w, e, 'burning-row', e.mem.x, e.mem.y, 0, 5, e.damage * 0.32, { angle: e.aim, length, width: 44 });
    }
    e.mem.n += 1;
    if (e.phase > 0 && e.mem.n < 2) {
      next(e, 0);
      return;
    }
    if (bumped) w.fx('slam', e.x, e.y, 70);
    rest(e, bumped ? 2.1 : 1.3);
    if (bumped) act(e, 'stunned');
  }
}

/** Rings with a gap: walk through the gap or dash the ring. */
function blades(w: World, e: Enemy): void {
  halt(e);
  if (e.mem.step === 0) {
    if (e.mem.t > 0.65) {
      act(e, 'attack');
      e.mem.x = w.rng.range(0, Math.PI * 2);
      next(e, 1);
    }
    return;
  }
  const rings = 3 + e.phase;
  if (e.mem.n < rings && e.mem.t > e.mem.n * 0.62) {
    const count = 20;
    const gap = e.mem.x + e.mem.n * 1.1;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const off = Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap)));
      if (off < 0.42 || off > Math.PI - 0.42) continue;
      shoot(w, e, 'blade', a, 150, 0.5, 9, 3);
    }
    w.fx('shockwave', e.x, e.y, 60);
    e.mem.n += 1;
  }
  if (e.mem.n >= rings && e.mem.t > rings * 0.62 + 0.2) rest(e, 1.2);
}

function bales(w: World, e: Enemy, t: Target): void {
  halt(e);
  e.aim = t.angle;
  const total = 5 + e.phase * 3 + w.players.length;
  if (e.mem.t < 0.5 || e.mem.t < 0.5 + e.mem.n * 0.2) return;
  if (e.mem.n === 0) act(e, 'attack');
  if (e.mem.n >= total) {
    rest(e, 1.4);
    return;
  }
  const p = w.livingPlayers()[e.mem.n % Math.max(1, w.livingPlayers().length)] ?? t;
  // First at your feet, then around you, so standing still and panicking are both wrong.
  const a = w.rng.range(0, Math.PI * 2);
  const r = e.mem.n % 3 === 0 ? 0 : w.rng.range(50, 125);
  const burning = e.phase > 0;
  lob(w, e, 'bale', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1.05, 52, 0.85, (z) => {
    w.fx('explosion', z.x, z.y, z.radius);
    if (burning) puddle(w, e, 'fire', z.x, z.y, 40, 2.6, e.damage * 0.3);
  });
  e.mem.n += 1;
}

function thresh(w: World, e: Enemy): void {
  halt(e);
  if (e.mem.step === 0) {
    telegraph(w, e, 'warn-circle', e.x, e.y, 0.8, { radius: 125 }, (z) => {
      act(e, 'attack');
      w.fx('slam', e.x, e.y, 125);
      strike(w, e, z, 1);
      // The second swing covers where you just ran to.
      hazard(w, 'warn-ring', e.x, e.y, 0.7, { radius: 225, width: 100 }, (ring) => {
        w.fx('shockwave', ring.x, ring.y, ring.radius);
        strike(w, e, ring, 0.8);
      });
      next(e, 2);
    });
    next(e, 1);
  } else if (e.mem.step === 2 && e.mem.t > 0.85) rest(e, 1.4);
}

/** Three furrows, then straw down each of them. */
function fan(w: World, e: Enemy, t: Target): void {
  halt(e);
  if (e.mem.step === 0) {
    act(e, 'windup');
    e.aim = t.angle;
    for (let i = -1; i <= 1; i += 1) {
      const angle = e.aim + i * 0.5;
      const length = mindOf(w).field.clearRun(e.x, e.y, angle, 380, 4);
      telegraph(w, e, 'warn-line', e.x, e.y, 0.7, { angle, length, width: 34 }, (z) => {
        strike(w, e, z, 0.9);
        for (let k = 0; k < 3; k += 1) shoot(w, e, 'straw', angle, 230 + k * 45, 0.5, 7, 1.6);
      });
    }
    next(e, 1);
  } else if (e.mem.t > 0.7) {
    if (e.action === 'windup') act(e, 'attack');
    if (e.mem.t < 1) return;
    e.mem.n += 1;
    if (e.mem.n >= 2 + e.phase) rest(e, 1.2);
    else next(e, 0);
  }
}
