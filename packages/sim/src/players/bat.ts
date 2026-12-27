import { CLASSES, TICK_DT, PLAYER_RADIUS, circleBlocked } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import { addBleed } from '../enemies';
import { spawnProjectile } from '../projectiles';
import type { Enemy, Player } from '../types';
import type { World } from '../world';
import { spawnZone } from '../zones';
import { aimPoint, area, blast, has, power } from './common';

const DEF = CLASSES.bat;
export const BLEED_SECONDS = 3;
export const bleedDps = (p: Player): number => (DEF.primary.damage * power(p) * 1.5) / BLEED_SECONDS;

/** Unseen: the first attack after a dash hits three times as hard. */
function ambush(p: Player): number {
  if (!p.mem.ambush) return 1;
  p.mem.ambush = 0;
  return 3;
}

export function batPrimary(w: World, p: Player): void {
  const n = 3 + p.stats.projectiles;
  const gap = Math.min(0.17, 1.1 / n);
  const damage = DEF.primary.damage * power(p) * ambush(p);
  const rake = has(p, 'bat.rend.1');
  for (let i = 0; i < n; i += 1) {
    const a = p.aim + (i - (n - 1) / 2) * gap;
    spawnProjectile(w, {
      kind: 'knife', hostile: false, owner: p.id, x: p.x + Math.cos(a) * 8, y: p.y + Math.sin(a) * 8,
      vx: Math.cos(a) * 560, vy: Math.sin(a) * 560, radius: 8, damage, ttl: 0.28, z: 12, pierce: 1 + p.stats.pierce,
      knockback: 38, via: 'primary',
      onHit: rake ? (_w, _shot, target) => addBleed(target as Enemy, bleedDps(p), BLEED_SECONDS, p.id) : undefined
    });
  }
}

export function batSecondary(w: World, p: Player): void {
  const from = { x: p.x, y: p.y };
  const to = aimPoint(p, 240);
  // Walk back from the cursor to the first place a bat fits.
  for (let k = 1; k >= 0; k -= 0.05) {
    const x = from.x + (to.x - from.x) * k;
    const y = from.y + (to.y - from.y) * k;
    if (k > 0.01 && circleBlocked(w.level, x, y, PLAYER_RADIUS)) continue;
    p.x = x;
    p.y = y;
    break;
  }
  p.iframes = Math.max(p.iframes, 0.3);
  const r = 74 * area(p);
  w.fx('blink', from.x, from.y, 0, p.id, p.x, p.y);
  w.fx('dive', p.x, p.y, r, p.id);
  const hit = blast(w, p, p.x, p.y, r, DEF.secondary.damage * power(p) * ambush(p), 'secondary', { crit: true, knockback: 110 });
  if (has(p, 'bat.rend.4')) {
    for (const e of hit) {
      if (e.dead || e.bleeds.length === 0) continue;
      let left = 0;
      for (const b of e.bleeds) left += b.dps * Math.max(0, b.t);
      w.fx('claw', e.x, e.y, e.radius * 2, p.id);
      damageEnemy(w, e, left * 2, { source: p.id, via: 'proc', crit: false });
      if (!e.dead) e.bleeds = [];
    }
  }
  if (has(p, 'bat.shadow.4') && hit.some((e) => e.dead)) p.secondaryCd = Math.min(p.secondaryCd, 0.15);
}

export function batDash(w: World, p: Player): void {
  if (has(p, 'bat.shadow.5')) {
    p.iframes = Math.max(p.iframes, 0.18 + 0.5);
    p.mem.ambush = 1;
  }
  if (!has(p, 'bat.shadow.1')) return;
  const r = 85 * area(p);
  spawnZone(w, {
    kind: 'decoy', hostile: false, owner: p.id, x: p.x, y: p.y, radius: 14, life: 2,
    onEnd: (world, z) => {
      if (!has(p, 'bat.shadow.3')) return;
      world.fx('explosion', z.x, z.y, r, p.id);
      blast(world, p, z.x, z.y, r, DEF.primary.damage * 9 * power(p), 'proc', { knockback: 160 });
    }
  });
}

export function batUltimate(_w: World, p: Player): void {
  p.mem.colony = 9;
  p.mem.colonyT = 0;
  p.mem.colonyRound = 0;
  colonyHits.set(p, []);
}
const colonyHits = new WeakMap<Player, number[]>();

export function stepBat(w: World, p: Player): void {
  if (!(p.mem.colony > 0)) return;
  p.mem.colonyT -= TICK_DT;
  while (p.mem.colonyT <= 0 && p.mem.colony > 0) {
    p.mem.colony -= 1;
    p.mem.colonyT += 0.07;
    const seen = colonyHits.get(p) ?? [];
    let scale = 1;
    let e = w.nearestEnemy(p.x, p.y, 320, seen);
    if (!e) {
      // Everyone has had a turn: go round again, softer, so a lone boss is not deleted.
      p.mem.colonyRound = 1;
      seen.length = 0;
      e = w.nearestEnemy(p.x, p.y, 320);
      if (!e) return;
    }
    if (p.mem.colonyRound) scale = 0.5;
    seen.push(e.id);
    w.fx('clone-strike', p.x, p.y, 0, p.id, e.x, e.y);
    damageEnemy(w, e, DEF.ultimate.damage * scale * power(p), { source: p.id, via: 'ultimate', knockback: 140 });
  }
}

/** Red Moon. The corpse still carries its bleeds when this runs. */
export function redMoon(w: World, corpse: Enemy): void {
  const wound = corpse.bleeds.find((b) => {
    const owner = w.player(b.owner);
    return owner !== undefined && has(owner, 'bat.rend.5');
  });
  const p = wound && w.player(wound.owner);
  if (!p) return;
  const r = 95 * area(p);
  w.fx('claw', corpse.x, corpse.y, r, p.id);
  for (const e of w.enemiesIn(corpse.x, corpse.y, r)) {
    for (let i = 0; i < 3; i += 1) addBleed(e, bleedDps(p), BLEED_SECONDS, p.id);
  }
}
