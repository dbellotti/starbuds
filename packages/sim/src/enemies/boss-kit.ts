import { TICK_DT } from '@starbuds/shared';

import { spawnPickup } from '../pickups';
import type { Enemy } from '../types';
import type { World } from '../world';
import { BERRY_HEAL, act, blinkTo, chase, findSpot, halt, interrupt, type Target } from './kit';

/**
 * Bosses run a loop: pressure (chase) -> pattern (telegraphed) -> opening (recover).
 * `mem.pat` is the running pattern (0 = none), `mem.step` its stage, `mem.t` seconds in that stage.
 */
export function begin(w: World, e: Enemy, pattern: number): void {
  e.mem.last = pattern;
  e.mem.pat = pattern;
  e.mem.n = 0;
  next(e, 0);
  act(e, 'windup');
  e.vx = 0;
  e.vy = 0;
  w.emit({ type: 'enemy-cast', id: e.id, kind: e.kind, x: e.x, y: e.y });
}

export function next(e: Enemy, step: number): void {
  e.mem.step = step;
  e.mem.t = 0;
}

/** Ends the pattern with a breather the player can punish. */
export function rest(e: Enemy, seconds: number): void {
  e.mem.pat = 0;
  // Openings shrink a little as it gets desperate, but never vanish.
  e.mem.rest = seconds * (e.hp < e.maxHp * 0.5 ? 0.65 : 0.85);
  act(e, 'recover');
}

/** Weighted choice that never repeats the previous pattern. */
export function choose(w: World, e: Enemy, options: ReadonlyArray<readonly [pattern: number, weight: number]>): number {
  let total = 0;
  for (const [p, weight] of options) if (p !== e.mem.last) total += weight;
  let roll = w.rng.range(0, total);
  for (const [p, weight] of options) {
    if (p === e.mem.last) continue;
    roll -= weight;
    if (roll <= 0) return p;
  }
  return options[0][0];
}

/** Handles recover + chase. Returns true when it is time to start a new pattern. */
export function betweenPatterns(w: World, e: Enemy, t: Target, pressure: number, speed: number): boolean {
  if (e.action === 'recover' || e.action === 'idle' || e.action === 'stunned') {
    halt(e, 0.25);
    if (e.actionT < e.mem.rest) return false;
    act(e, 'move');
    e.mem.rest = 0;
    return false;
  }
  // Nor may anyone hide from it behind a fence, or outrun it for ever.
  e.mem.lost = t.clear && t.d < 430 ? 0 : (e.mem.lost ?? 0) + TICK_DT;
  if (e.mem.lost > 9 && blinkTo(w, e, findSpot(w, t.x, t.y, 170, 240))) {
    e.mem.lost = 0;
    e.mem.rest = 0.6;
    act(e, 'recover');
    return false;
  }
  if (t.d > 430) {
    chase(w, e, t, speed * 2.6);
    return false;
  }
  if (t.d > 55 || !t.clear) chase(w, e, t, speed);
  else halt(e);
  return e.actionT > pressure && t.clear;
}

export function enterPhase(w: World, e: Enemy, phase: number, pause: number): void {
  interrupt(e);
  e.phase = phase;
  e.mem.last = 0;
  rest(e, pause);
  w.fx('nova', e.x, e.y, 150);
  // Hurting it this badly shakes something loose: a second chance for whoever is limping.
  for (let i = 0; i < 1 + w.players.length; i += 1) spawnPickup(w, 'berry', e.x, e.y, BERRY_HEAL);
  w.emit({ type: 'boss-phase', phase });
}
