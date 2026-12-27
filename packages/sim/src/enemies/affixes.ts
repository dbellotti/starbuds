import { TICK_DT } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import type { Enemy } from '../types';
import type { World } from '../world';
import { act, blinkTo, dist, findSpot, hazard, strike } from './kit';
import { spawnEnemy } from './spawn';

const STORM_REACH = 230;

export function stepAffixes(w: World, e: Enemy): void {
  e.mem.affixT -= TICK_DT;
  for (const affix of e.affixes) {
    if (affix === 'storm' && e.mem.affixT <= 0) {
      e.mem.affixT = 2;
      const p = w.nearestPlayer(e.x, e.y);
      if (!p || dist(p, e) > STORM_REACH) continue;
      // One bolt where you stand, one at random near it.
      bolt(w, e, p.x, p.y);
      const a = w.rng.range(0, Math.PI * 2);
      bolt(w, e, e.x + Math.cos(a) * 80, e.y + Math.sin(a) * 80);
    } else if (affix === 'blink' && e.mem.affixT <= 0 && e.sinceHurt < 0.1 && (e.action === 'move' || e.action === 'recover')) {
      e.mem.affixT = 1.8;
      if (blinkTo(w, e, findSpot(w, e.x, e.y, 70, 120))) act(e, 'move');
    }
  }
  const crow = e.kind === 'crow' && e.maxShield > 0;
  if ((crow && e.sinceHurt > 1.5) || (e.affixes.includes('warded') && e.sinceHurt > 4)) {
    e.shield = Math.min(e.maxShield, e.shield + e.maxShield * TICK_DT);
  }
}

function bolt(w: World, e: Enemy, x: number, y: number): void {
  hazard(w, 'warn-circle', x, y, 0.75, { radius: 34 }, (z) => {
    w.fx('thunder', z.x, z.y, z.radius);
    strike(w, e, z, 0.7);
  });
}

export function affixDeath(w: World, e: Enemy): void {
  if (e.affixes.includes('volatile')) {
    const radius = 62 + e.radius;
    hazard(w, 'warn-circle', e.x, e.y, 0.8, { radius }, (z) => {
      w.fx('explosion', z.x, z.y, radius);
      strike(w, e, z, 1.2);
      for (const other of w.enemiesIn(z.x, z.y, radius)) {
        if (!other.boss) damageEnemy(w, other, 40, { source: 0, via: 'proc', knockback: 180, fromX: z.x, fromY: z.y });
      }
    });
  }
  if (e.affixes.includes('splitting')) breed(w, e, 0.14);
}

/** Two smaller, simpler copies. Shared by the splitting affix and awakened skunks. */
export function breed(w: World, e: Enemy, hpShare: number): void {
  for (let i = 0; i < 2; i += 1) {
    const spot = findSpot(w, e.x, e.y, 6, 26) ?? { x: e.x, y: e.y };
    const child = spawnEnemy(w, e.kind, spot.x, spot.y, { scale: e.scale * 0.72 });
    if (!child) return;
    child.maxHp = Math.max(4, Math.round(e.maxHp * hpShare));
    child.hp = child.maxHp;
    child.mem.risen = 1;
    child.kx = (i === 0 ? 1 : -1) * 170;
  }
}
