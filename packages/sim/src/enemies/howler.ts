import { TICK_DT } from '@starbuds/shared';

import type { Enemy } from '../types';
import type { World } from '../world';
import { begin, betweenPatterns, choose, enterPhase, next, rest } from './boss-kit';
import {
  act, blinkTo, chase, findSpot, halt, lead, mindOf, orbit, ram, shoot, strike, telegraph, type Target
} from './kit';
import { spawnEnemy } from './spawn';

const POUNCE = 1;
const CRESCENT = 2;
const HOWL = 3;
const MOONRUN = 4;

const LEAP_TIME = 0.42;
const DASH_SPEED = 680;

/** Old Howler, and (with `mem.phantom`) the two copies it hides among. */
export function stepHowler(w: World, e: Enemy, t: Target): void {
  const phantom = e.mem.phantom > 0;
  e.mem.t += TICK_DT;
  if (phantom) {
    e.mem.fade -= TICK_DT;
    const real = w.enemy(e.mem.phantom);
    if (e.mem.fade <= 0 || !real) {
      w.fx('blink', e.x, e.y, e.radius);
      e.mem.spent = 1;
      e.dead = true;
      return;
    }
  } else {
    if (e.phase === 0 && e.hp <= e.maxHp * 0.5) {
      enterPhase(w, e, 1, 1);
      split(w, e, t);
      return;
    }
    if (e.phase === 1) {
      e.mem.split -= TICK_DT;
      if (e.mem.split <= 0 && e.mem.pat === 0) split(w, e, t);
    }
  }

  switch (e.mem.pat) {
    case POUNCE:
      pounce(w, e, t, phantom ? 2 : 2 + e.phase);
      return;
    case CRESCENT:
      crescent(w, e, t);
      return;
    case HOWL:
      howl(w, e, t);
      return;
    case MOONRUN:
      moonRun(w, e, t, e.phase === 0 ? 1 : 3);
      return;
    default:
      if (!betweenPatterns(w, e, t, 0.75, e.speed)) return;
      if (phantom) begin(w, e, choose(w, e, [[POUNCE, 3], [CRESCENT, 2], [MOONRUN, 1]]));
      else begin(w, e, choose(w, e, [[POUNCE, 3], [CRESCENT, 3], [HOWL, 1.6], [MOONRUN, 2.4]]));
  }
}

/** Three wolves, one of them bleeding. The boss bar follows the real one; the others fade. */
function split(w: World, e: Enemy, t: Target): void {
  e.mem.split = 22;
  for (let i = 0; i < 2; i += 1) {
    const spot = findSpot(w, t.x, t.y, 130, 190) ?? { x: e.x, y: e.y };
    const copy = spawnEnemy(w, 'howler', spot.x, spot.y, { hpScale: 0.09, scale: 0.96 });
    if (!copy) continue;
    copy.boss = false;
    copy.phase = 1;
    copy.damage *= 0.6;
    copy.mem.phantom = e.id;
    copy.mem.fade = 13;
    copy.mem.pat = 0;
    copy.mem.t = 0;
    rest(copy, 0.9 + i * 0.7);
    w.fx('summon', spot.x, spot.y, 40);
  }
  blinkTo(w, e, findSpot(w, t.x, t.y, 130, 190));
}

function pounce(w: World, e: Enemy, t: Target, leaps: number): void {
  if (e.mem.step === 0) {
    const at = lead(w, t, 0.8, 0.5);
    const a = Math.atan2(at.y - e.y, at.x - e.x);
    const d = mindOf(w).field.clearRun(e.x, e.y, a, Math.min(300, Math.hypot(at.x - e.x, at.y - e.y)), 10);
    e.aim = a;
    e.mem.reach = d;
    const crouch = e.mem.n === 0 ? 0.55 : 0.34;
    e.mem.wait = crouch;
    act(e, 'windup');
    telegraph(w, e, 'warn-circle', e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, crouch + LEAP_TIME, { radius: 66 }, (z) => {
      w.fx('slam', z.x, z.y, z.radius);
      strike(w, e, z, 1);
    });
    next(e, 1);
  } else if (e.mem.step === 1) {
    halt(e);
    if (e.mem.t < e.mem.wait) return;
    act(e, 'attack');
    e.vx = (Math.cos(e.aim) * e.mem.reach) / LEAP_TIME;
    e.vy = (Math.sin(e.aim) * e.mem.reach) / LEAP_TIME;
    next(e, 2);
  } else if (e.mem.t >= LEAP_TIME) {
    e.vx = 0;
    e.vy = 0;
    e.mem.n += 1;
    if (e.mem.n >= leaps) rest(e, 1.35);
    else next(e, 0);
  }
}

function crescent(w: World, e: Enemy, t: Target): void {
  if (e.mem.step === 0) {
    // Runs you down first; the slash itself always gives fair warning.
    if (e.mem.t < 1.1 && t.d > 85) {
      if (e.action !== 'move') act(e, 'move');
      chase(w, e, t, e.speed * 2.1);
      return;
    }
    act(e, 'windup');
    e.vx = 0;
    e.vy = 0;
    e.aim = t.angle;
    telegraph(w, e, 'warn-cone', e.x, e.y, e.mem.n === 0 ? 0.55 : 0.42, { angle: e.aim, length: 128, width: 2.1 }, (z) => {
      act(e, 'attack');
      w.fx('claw', e.x, e.y, 128, 0, e.x + Math.cos(e.aim) * 90, e.y + Math.sin(e.aim) * 90);
      strike(w, e, z, 0.9);
      const blades = e.phase === 0 ? 3 : 5;
      for (let i = 0; i < blades; i += 1) {
        shoot(w, e, 'blade', e.aim + (i - (blades - 1) / 2) * 0.34, 190, 0.6, 9, 1.7);
      }
      next(e, 2);
    });
    next(e, 1);
  } else if (e.mem.step === 2 && e.mem.t > 0.3) {
    e.mem.n += 1;
    if (e.mem.n >= 2 + e.phase) rest(e, 1.2);
    else next(e, 0);
  }
}

function howl(w: World, e: Enemy, t: Target): void {
  halt(e);
  if (e.mem.step === 0) {
    telegraph(w, e, 'warn-ring', e.x, e.y, 0.95, { radius: 210, width: 95 }, (z) => {
      act(e, 'attack');
      w.fx('howl', e.x, e.y, 210);
      strike(w, e, z, 0.7);
      let crows = 0;
      for (const other of w.enemies) if (other.kind === 'crow') crows += 1;
      const pack = Math.min(22 - crows, 5 + e.phase * 2 + w.players.length);
      for (let i = 0; i < pack; i += 1) {
        const spot = findSpot(w, t.x, t.y, 190, 260);
        if (spot && spawnEnemy(w, 'crow', spot.x, spot.y, { awakened: e.phase > 0 })) w.fx('summon', spot.x, spot.y, 14);
      }
      next(e, 2);
    });
    next(e, 1);
  } else if (e.mem.step === 2 && e.mem.t > 0.5) rest(e, 1.3);
}

function moonRun(w: World, e: Enemy, t: Target, dashes: number): void {
  if (e.mem.step === 0) {
    if (e.action !== 'move') act(e, 'move');
    orbit(w, e, t, 160, e.speed * 2.6);
    if (e.mem.t < (e.mem.n === 0 ? 0.8 : 0.3)) return;
    const at = lead(w, t, 0.5, 0.4);
    e.aim = Math.atan2(at.y - e.y, at.x - e.x);
    e.mem.reach = mindOf(w).field.clearRun(e.x, e.y, e.aim, 370, 10);
    e.mem.wait = e.mem.n === 0 ? 0.6 : 0.42;
    e.mem.hits = 0;
    e.vx = 0;
    e.vy = 0;
    act(e, 'windup');
    telegraph(w, e, 'warn-line', e.x, e.y, e.mem.wait, { angle: e.aim, length: e.mem.reach + 20, width: 52 });
    next(e, 1);
  } else if (e.mem.step === 1) {
    if (e.mem.t < e.mem.wait) return;
    act(e, 'attack');
    next(e, 2);
  } else {
    e.vx = Math.cos(e.aim) * DASH_SPEED;
    e.vy = Math.sin(e.aim) * DASH_SPEED;
    ram(w, e, 20, 1);
    if (e.mem.t < e.mem.reach / DASH_SPEED) return;
    e.vx = 0;
    e.vy = 0;
    e.mem.n += 1;
    if (e.mem.n >= dashes) rest(e, 1.3);
    else next(e, 0);
  }
}

