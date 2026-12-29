import { PLAYER_RADIUS, TICK_DT } from '@starbuds/shared';

import type { Enemy } from '../types';
import type { World } from '../world';
import {
  act, blinkTo, chase, dist, face, findSpot, halt, hurt, lead, lob, mayAttack, mindOf, orbit, puddle, push, ram,
  shoot, strike, telegraph, windup, type Target
} from './kit';
import { poisonFactor } from './spawn';

/* ----- Crow: a nuisance alone, a problem in numbers. Swoops, pecks, flaps off. ----- */

export function stepCrow(w: World, e: Enemy, t: Target): void {
  if (e.action === 'recover') {
    if (e.actionT > 0.55) act(e, 'move');
    return;
  }
  if (e.action === 'attack') {
    halt(e, 0.2);
    if (e.actionT > 0.16) {
      act(e, 'recover');
      const a = t.angle + Math.PI + e.mem.side * 0.7;
      e.vx = Math.cos(a) * e.speed * 1.1;
      e.vy = Math.sin(a) * e.speed * 1.1;
    }
    return;
  }
  const weave = t.d > 45 ? Math.sin(w.time * 4.2 + e.mem.seed) * 0.65 : 0;
  // Slows as it lines up, then commits.
  const burst = 0.88 + 0.3 * Math.max(0, Math.sin(w.time * 2.1 + e.mem.seed * 3));
  chase(w, e, t, e.speed * burst, weave);
  if (t.d < e.radius + PLAYER_RADIUS + 1) {
    act(e, 'attack');
    if (t.player) hurt(w, e, t.player, 1);
  }
}

/* ----- Fox: circles just out of reach, then commits to a line. ----- */

const FOX_LUNGE = 155;
const FOX_SPEED = 500;

function foxWindup(w: World, e: Enemy, t: Target, seconds: number): void {
  windup(w, e);
  const at = lead(w, t, 0.4, 0.45);
  e.aim = Math.atan2(at.y - e.y, at.x - e.x);
  e.mem.wait = seconds;
  e.mem.reach = mindOf(w).field.clearRun(e.x, e.y, e.aim, FOX_LUNGE, 8);
  telegraph(w, e, 'warn-line', e.x, e.y, seconds, { angle: e.aim, length: e.mem.reach + 12, width: 26 });
}

export function stepFox(w: World, e: Enemy, t: Target): void {
  switch (e.action) {
    case 'windup':
      if (e.actionT < e.mem.wait) return;
      act(e, 'attack');
      e.mem.hits = 0;
      return;
    case 'attack':
      e.vx = Math.cos(e.aim) * FOX_SPEED;
      e.vy = Math.sin(e.aim) * FOX_SPEED;
      ram(w, e, e.radius, 1);
      if (e.actionT < e.mem.reach / FOX_SPEED) return;
      push(e, 0, 0, 0.8);
      if (e.awakened && e.mem.n < 2) {
        e.mem.n += 1;
        blinkTo(w, e, findSpot(w, t.x, t.y, 85, 120));
        foxWindup(w, e, { ...t, angle: Math.atan2(t.y - e.y, t.x - e.x) }, 0.4);
        return;
      }
      act(e, 'recover');
      return;
    case 'recover':
      halt(e);
      if (e.actionT > (e.awakened ? 1.15 : 0.75)) {
        act(e, 'move');
        e.mem.cd = w.rng.range(1, 2);
        e.mem.side = w.rng.chance(0.5) ? 1 : -1;
      }
      return;
    default:
      orbit(w, e, t, 108, e.speed);
      if (t.clear && t.d < 145 && mayAttack(w, e)) {
        e.mem.n = 0;
        foxWindup(w, e, t, 0.5);
      }
  }
}

/* ----- Skunk: slow, unbothered, ruins the floor. ----- */

const MAX_PUDDLES = 46;

export function stepSkunk(w: World, e: Enemy, t: Target): void {
  e.mem.trail = (e.mem.trail ?? 0.6) - TICK_DT;
  if (e.mem.trail <= 0 && e.action === 'move' && t.d < 420) {
    e.mem.trail = 0.8;
    let puddles = 0;
    for (const z of w.zones) if (z.kind === 'poison') puddles += 1;
    if (puddles < MAX_PUDDLES) puddle(w, e, 'poison', e.x, e.y, 19 * e.scale, 3.4, e.damage * poisonFactor(w));
  }
  if (e.action === 'windup') {
    halt(e);
    face(e, t);
    if (e.actionT < 0.45) return;
    act(e, 'attack');
    const at = lead(w, t, 0.95);
    lob(w, e, 'glob', at.x, at.y, 0.95, 36, 1, () => {
      puddle(w, e, 'poison', at.x, at.y, 32, 3, e.damage * poisonFactor(w));
    });
    return;
  }
  if (e.action === 'attack') {
    if (e.actionT > 0.25) act(e, 'move');
    return;
  }
  // Ambles in wide curves so the trail closes off space rather than drawing a line at you.
  const drift = Math.sin(w.time * 0.9 + e.mem.seed) * 0.9;
  if (t.d < 70) orbit(w, e, t, 95, e.speed);
  else chase(w, e, t, e.speed, drift);
  if (t.d < 230 && mayAttack(w, e)) {
    windup(w, e);
    e.mem.cd = w.rng.range(3, 4.4);
  }
}

/* ----- Weasel: gone, then under your feet. ----- */

const ERUPT_RADIUS = 44;

export function stepWeasel(w: World, e: Enemy, t: Target): void {
  switch (e.action) {
    case 'windup':
      halt(e);
      if (e.actionT > 0.45) act(e, 'hidden');
      return;
    case 'hidden':
      if (e.mem.n === 1) {
        push(e, 0, 0, 1);
        return; // Waiting under the mark; the telegraph brings it up.
      }
      chase(w, e, t, e.speed * 1.65);
      if (t.d < 16 || (e.actionT > 2.4 && t.d < 150)) {
        e.mem.n = 1;
        push(e, 0, 0, 1);
        telegraph(w, e, 'warn-circle', e.x, e.y, 0.6, { radius: ERUPT_RADIUS * e.scale }, (z) => {
          act(e, 'attack');
          strike(w, e, z, 1);
          w.fx('stone-ring', e.x, e.y, z.radius);
          if (e.awakened) {
            for (let i = 0; i < 8; i += 1) {
              shoot(w, e, 'stone', (i / 8) * Math.PI * 2 + e.mem.seed, 165, 0.6, 6, 1.3);
            }
          }
        });
      } else if (e.actionT > 4) {
        act(e, 'move');
        e.mem.cd = 1;
      }
      return;
    case 'attack':
      halt(e);
      if (e.actionT > 0.3) act(e, 'recover');
      return;
    case 'recover':
      halt(e);
      if (e.actionT > 0.9) {
        act(e, 'move');
        e.mem.cd = w.rng.range(1.4, 2.4);
      }
      return;
    default: {
      // Above ground it scampers: short nervous dashes at a distance.
      const skitter = Math.sin(w.time * 7 + e.mem.seed) > -0.3 ? 1.05 : 0.15;
      orbit(w, e, t, 135, e.speed * skitter);
      if (t.d < 300 && mayAttack(w, e)) {
        e.mem.n = 0;
        windup(w, e);
      }
    }
  }
}

/* ----- Raccoon: keeps a coward's distance and throws rubbish. ----- */

const LOOT_RANGE = 130;

function steal(w: World, e: Enemy): boolean {
  let best = LOOT_RANGE;
  let found = -1;
  for (let i = 0; i < w.pickups.length; i += 1) {
    const p = w.pickups[i];
    if (p.dead || (p.kind !== 'xp' && p.kind !== 'xp-big')) continue;
    const d = dist(p, e);
    if (d < best) {
      best = d;
      found = i;
    }
  }
  if (found < 0) return false;
  const p = w.pickups[found];
  if (best < e.radius + 8) {
    e.mem.loot = (e.mem.loot ?? 0) + p.value;
    p.dead = true;
    return true;
  }
  if (!mindOf(w).field.clearLine(e.x, e.y, p.x, p.y, 8)) return false;
  push(e, ((p.x - e.x) / best) * e.speed * 1.25, ((p.y - e.y) / best) * e.speed * 1.25);
  e.aim = Math.atan2(e.vy, e.vx);
  return true;
}

export function stepRaccoon(w: World, e: Enemy, t: Target): void {
  if (e.action === 'windup') {
    halt(e);
    face(e, t);
    if (e.actionT < 0.45) return;
    act(e, 'attack');
    const throws = e.awakened ? 3 : 1;
    for (let i = 0; i < throws; i += 1) {
      const at = lead(w, t, 0.85);
      const spread = i === 0 ? 0 : 55;
      const a = w.rng.range(0, Math.PI * 2);
      lob(w, e, 'junk', at.x + Math.cos(a) * spread, at.y + Math.sin(a) * spread, 0.85 + i * 0.18, 30, 1);
    }
    return;
  }
  if (e.action === 'attack') {
    halt(e);
    if (e.actionT > 0.35) act(e, 'move');
    return;
  }
  if (!(e.awakened && steal(w, e))) {
    if (t.d < 120 && t.clear) {
      push(e, -Math.cos(t.angle + e.mem.side * 0.5) * e.speed, -Math.sin(t.angle + e.mem.side * 0.5) * e.speed);
      if (e.mem.bumped) e.mem.side = -e.mem.side;
      face(e, t);
    } else orbit(w, e, t, 175, e.speed * 0.8);
  }
  if (t.d < 250 && t.clear && mayAttack(w, e)) {
    windup(w, e);
    e.mem.cd = w.rng.range(2, 3);
  }
}

/* ----- Hawk: wheels wide and fast, marks a line, falls on it. ----- */

const DIVE_LENGTH = 330;
const DIVE_SPEED = 660;

export function stepHawk(w: World, e: Enemy, t: Target): void {
  switch (e.action) {
    case 'windup':
      if (e.actionT < 0.7) return;
      act(e, 'attack');
      e.mem.hits = 0;
      e.mem.x = e.x;
      e.mem.y = e.y;
      return;
    case 'attack': {
      e.vx = Math.cos(e.aim) * DIVE_SPEED;
      e.vy = Math.sin(e.aim) * DIVE_SPEED;
      ram(w, e, e.radius, 1);
      if (e.actionT < e.mem.reach / DIVE_SPEED) return;
      if (e.awakened) {
        const length = Math.hypot(e.x - e.mem.x, e.y - e.mem.y);
        if (length > 20) {
          puddle(w, e, 'feather-wall', e.mem.x, e.mem.y, 0, 3, e.damage * 0.4, { angle: e.aim, length, width: 18 });
        }
      }
      act(e, 'recover');
      return;
    }
    case 'recover':
      halt(e, 0.35);
      if (e.actionT > 1.1) {
        act(e, 'move');
        e.mem.cd = w.rng.range(1.6, 2.8);
      }
      return;
    default:
      orbit(w, e, t, 165, e.speed);
      if (t.d < 230 && t.d > 70 && t.clear && mayAttack(w, e)) {
        windup(w, e);
        const at = lead(w, t, 0.7, 0.5);
        e.aim = Math.atan2(at.y - e.y, at.x - e.x);
        e.mem.reach = mindOf(w).field.clearRun(e.x, e.y, e.aim, DIVE_LENGTH, 8);
        telegraph(w, e, 'warn-line', e.x, e.y, 0.7, { angle: e.aim, length: e.mem.reach, width: 28 });
      }
  }
}

