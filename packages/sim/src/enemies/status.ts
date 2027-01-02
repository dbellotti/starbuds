import { MAX_BLEEDS } from '@starbuds/shared';

import type { Enemy } from '../types';

/** Bosses shrug stuns off; elites get a breather between them so nothing important is ever locked forever. */
export function stunEnemy(e: Enemy, seconds: number): void {
  if (e.dead || e.boss || e.action === 'hidden' || (e.elite && e.mem.stunGuard > 0)) return;
  const t = e.elite ? seconds * 0.5 : seconds;
  if (t <= e.stunT) return;
  e.stunT = t;
  if (e.elite) e.mem.stunGuard = t + 1.5;
}

export function slowEnemy(e: Enemy, fraction: number, seconds: number): void {
  if (e.dead) return;
  const f = Math.min(0.9, e.boss ? fraction * 0.4 : fraction);
  // The strongest slow wins; a weaker one may only extend the time once it is the one left.
  if (e.slowT <= 0 || f >= e.slow) {
    e.slowT = f > e.slow || e.slowT <= 0 ? seconds : Math.max(e.slowT, seconds);
    e.slow = f;
  }
}

export function tauntEnemy(e: Enemy, playerId: number, seconds: number): void {
  if (e.dead) return;
  e.tauntedBy = playerId;
  e.tauntT = Math.max(e.tauntT, e.boss ? seconds * 0.5 : seconds);
}

/** At the cap the stack with the least damage left is replaced. */
export function addBleed(e: Enemy, dps: number, seconds: number, owner: number): void {
  if (e.dead || dps <= 0) return;
  const fresh = { dps, t: seconds, owner };
  if (e.bleeds.length < MAX_BLEEDS) {
    e.bleeds.push(fresh);
    return;
  }
  let weakest = 0;
  for (let i = 1; i < e.bleeds.length; i += 1) {
    if (e.bleeds[i].dps * e.bleeds[i].t < e.bleeds[weakest].dps * e.bleeds[weakest].t) weakest = i;
  }
  if (e.bleeds[weakest].dps * e.bleeds[weakest].t < dps * seconds) e.bleeds[weakest] = fresh;
}
