import { ENEMIES } from '@starbuds/shared';

import { spawnPickup } from '../pickups';
import type { Enemy } from '../types';
import type { World } from '../world';
import { affixDeath, breed } from './affixes';
import { BERRY_HEAL, mindOf } from './kit';

/** Drops, awakened and affix death effects, boss death. Called once, after `dead` is set. */
export function onEnemyDeath(w: World, e: Enemy): void {
  if (e.mem.phantom > 0) {
    w.fx('blink', e.x, e.y, e.radius);
    return;
  }
  drops(w, e);
  if (e.boss) {
    w.mem.bossDown = 1;
    w.mem.bossX = e.x;
    w.mem.bossY = e.y;
    w.emit({ type: 'boss-dead', kind: e.kind, x: e.x, y: e.y });
    return;
  }
  if (e.kind === 'crow' && e.mem.leader === e.id) breakFlock(w, e);
  // Once the stage is won nothing may explode, split or come back.
  if (w.stage.phase === 'cleared' || w.mem.bossDown) return;
  affixDeath(w, e);
  if (e.kind === 'skunk' && e.awakened && !e.mem.risen) breed(w, e, 0.45);
  if (!e.elite && !e.mem.risen && e.kind !== 'owl') {
    const { fallen } = mindOf(w);
    fallen.push({ kind: e.kind, awakened: e.awakened, x: e.x, y: e.y, time: w.time });
    if (fallen.length > 12) fallen.shift();
  }
}

function breakFlock(w: World, leader: Enemy): void {
  for (const e of w.enemies) {
    if (e.dead || e.mem.leader !== leader.id) continue;
    e.shield = 0;
    e.maxShield = 0;
    w.fx('ward-break', e.x, e.y, e.radius);
  }
}

function drops(w: World, e: Enemy): void {
  const def = ENEMIES[e.kind];
  // Risen and split copies are pressure, not a farm.
  const scale = e.mem.risen ? 0.25 : (e.awakened ? 1.5 : 1) * (e.elite ? 5 : 1);
  // XP is shared by everyone, and more players meet more enemies: without this co-op would out-level solo.
  const crowd = 1 + 0.5 * Math.max(0, w.players.length - 1);
  // Full value while the night is young, so the first level comes fast; then density pays the bills.
  const worth = e.boss ? 1 : Math.max(0.33, 1 - 0.38 * w.stage.threat);
  const xp = (def.xp * scale * worth) / crowd;
  if (e.boss) {
    for (let i = 0; i < 10; i += 1) spawnPickup(w, 'xp-big', e.x, e.y, xp / 10);
    for (let i = 0; i < 3; i += 1) spawnPickup(w, 'stardust', e.x, e.y, Math.round((6 + 4 * w.stage.index) * w.night));
    spawnPickup(w, 'chest', e.x, e.y, 1);
    return;
  }
  const loot = e.mem.loot ?? 0;
  spawnPickup(w, xp + loot >= 6 ? 'xp-big' : 'xp', e.x, e.y, xp);
  if (loot > 0) spawnPickup(w, loot > 4 ? 'xp-big' : 'xp', e.x, e.y, loot * 2);
  if (e.elite) {
    spawnPickup(w, 'chest', e.x, e.y, 1);
    spawnPickup(w, 'berry', e.x, e.y, BERRY_HEAL);
    spawnPickup(w, 'stardust', e.x, e.y, 2 + w.stage.index + w.night);
    return;
  }
  // Rare berries with bad-luck protection, so a long fight always offers a way back.
  w.mem.berry = (w.mem.berry ?? 0) + 0.0004 * def.xp;
  if (!e.mem.risen && w.rng.chance(w.mem.berry)) {
    w.mem.berry = 0;
    spawnPickup(w, 'berry', e.x, e.y, BERRY_HEAL);
  }
}
