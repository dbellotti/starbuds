import {
  PLAYER_RADIUS, RIFT_RADIUS, SHARD_RADIUS, SHARD_SECONDS, STAGES, STAGE_SECONDS, TICK_DT, circleBlocked
} from '@starbuds/shared';

import { killEnemy } from './combat';
import { queueDraft } from './drafts';
import { HEART_RANGE } from './enemies/heart';
import { findSpot, mindOf } from './enemies/kit';
import { firstFarm, spawnEnemy } from './enemies/spawn';
import { seenUpright, spawnElite, spawnGroup, spawnPoint } from './enemies/waves';
import { spawnPickup } from './pickups';
import { healPlayer } from './players';
import type { Player } from './types';
import type { World } from './world';

/** Counted from the boss's death. After this, one player inside is enough to take everyone along. */
const RIFT_PATIENCE = 45;
const SHARD_STARDUST = 10;
const RIFT_SECONDS = 1.5;
const RIFT_DELAY = 1.6;
const VICTORY_DELAY = 3.5;
const DEFEAT_DELAY = 1.2;
const TRAVEL_HEAL = 0.3;
const RETURN_HP = 0.5;
const GENTLE_SECONDS = 28;
/** On the farm the crowd grows to full strength by here, so newcomers can find their feet. */
const WARMUP_SECONDS = 90;
/** Build-up, peak, lull. */
const WAVE_SECONDS = 38;

/** Everybody around the spawn point, nobody inside anybody else. */
export function gather(w: World): void {
  w.players.forEach((p, i) => {
    const angle = (i / Math.max(1, w.players.length)) * Math.PI * 2;
    const x = w.level.spawn.x + Math.cos(angle) * 30;
    const y = w.level.spawn.y + Math.sin(angle) * 30;
    const free = w.players.length > 1 && !circleBlocked(w.level, x, y, PLAYER_RADIUS);
    p.x = free ? x : w.level.spawn.x;
    p.y = free ? y : w.level.spawn.y;
  });
}

/** Called by loadStage after the level and StageState exist. Players are still empty on the very first call. */
export function startStage(w: World): void {
  const travelled = w.time > 0;
  w.mem.budget = 5;
  w.mem.elite = w.stage.index === 0 ? 75 : 45;
  gather(w);
  w.players.forEach((p) => {
    p.vx = 0;
    p.vy = 0;
    p.dashT = 0;
    // A Bullrush only ends itself while dashing. Left set, it would lock out every ability.
    p.mem.rush = 0;
    p.iframes = Math.max(p.iframes, 1.5);
    if (travelled) recover(w, p);
  });
  for (const o of w.orbitals) {
    const owner = w.player(o.owner);
    if (!owner) continue;
    o.x = owner.x;
    o.y = owner.y;
  }
}

function recover(w: World, p: Player): void {
  if (p.status === 'alive') {
    healPlayer(w, p, p.stats.maxHp * TRAVEL_HEAL);
    return;
  }
  p.status = 'alive';
  p.hp = p.stats.maxHp * RETURN_HP;
  p.revive = 0;
  p.bleedout = 0;
  w.emit({ type: 'revived', player: p.id });
}

/** Threat, spawning, shards, boss, rift, travel, victory and defeat. */
export function stepDirector(w: World): void {
  if (w.outcome || w.players.length === 0) return;
  const { stage } = w;
  if (checkDefeat(w)) return;
  switch (stage.phase) {
    case 'intro':
      stage.timer -= TICK_DT;
      if (stage.timer <= 0) {
        stage.phase = 'hunt';
        stage.timer = STAGE_SECONDS;
      }
      updateThreat(w);
      return;
    case 'hunt':
      stage.timer = Math.max(0, stage.timer - TICK_DT);
      w.mem.clock = (w.mem.clock ?? 0) + TICK_DT;
      updateThreat(w);
      stepShards(w);
      spawnWaves(w, 1);
      recycle(w);
      if (stage.timer <= 0 || (stage.shards.length > 0 && stage.shards.every((s) => s.done))) wakeBoss(w);
      return;
    case 'boss':
      w.mem.clock += TICK_DT;
      stepBossPhase(w);
      return;
    case 'cleared':
      stepCleared(w);
  }
}

function checkDefeat(w: World): boolean {
  // Saves and self-revives happen before a player goes down, so nobody standing means nobody is getting up.
  if (w.players.some((p) => p.status === 'alive')) {
    w.mem.fallen = 0;
    return false;
  }
  w.mem.fallen = (w.mem.fallen ?? 0) + TICK_DT;
  if (w.mem.fallen >= DEFEAT_DELAY) w.outcome = 'defeat';
  return true;
}

export function threatAt(stageIndex: number, seconds: number, shards: number, night: number): number {
  return stageIndex * 3.4 + (seconds / 60) * 0.75 + shards * 0.45 + (night - 1) * 0.55;
}

function updateThreat(w: World): void {
  const done = w.stage.shards.reduce((n, s) => n + (s.done ? 1 : 0), 0);
  w.stage.threat = threatAt(w.stage.index, w.mem.clock ?? 0, done, w.night);
}

/* ----- Shards ----- */

function stepShards(w: World): void {
  const living = w.livingPlayers();
  w.mem.surge = 0;
  w.stage.shards.forEach((s, index) => {
    if (s.done) return;
    let near = 0;
    for (const p of living) if (Math.hypot(p.x - s.x, p.y - s.y) < SHARD_RADIUS) near += 1;
    if (near === 0) {
      s.active = false;
      s.progress = Math.max(0, s.progress - (TICK_DT / SHARD_SECONDS) * 0.35);
      return;
    }
    if (!s.active && s.progress <= 0) {
      w.emit({ type: 'shard-start', index });
      // The crash of the first wave is part of touching the thing.
      w.mem.budget += (4 + w.stage.threat) * w.players.length;
    }
    s.active = true;
    w.mem.surge = 1;
    // Contested ground: every foe inside the ring holds it back, so surges are fought and not waited out.
    let foes = 0;
    for (const e of w.enemies) if (!e.dead && Math.hypot(e.x - s.x, e.y - s.y) < SHARD_RADIUS) foes += 1;
    s.progress += ((TICK_DT / SHARD_SECONDS) * (1 + 0.25 * (near - 1))) / (1 + Math.min(2, foes * 0.25));
    if (s.progress < 1) return;
    s.progress = 1;
    s.done = true;
    s.active = false;
    w.emit({ type: 'shard-done', index });
    w.fx('nova', s.x, s.y, 200);
    for (const e of w.enemiesIn(s.x, s.y, 170)) {
      const d = Math.hypot(e.x - s.x, e.y - s.y) || 1;
      e.kx += ((e.x - s.x) / d) * 380;
      e.ky += ((e.y - s.y) / d) * 380;
    }
    spawnPickup(w, 'berry', s.x, s.y, 14);
    // The dead get theirs too: they come back next stage and should not come back weaker.
    // Stardust per shard, so that even runs that end on the farm add up to something at the Silo.
    for (const p of w.players) {
      queueDraft(w, p, 'mutation');
      p.totals.stardust += SHARD_STARDUST;
    }
  });
}

/* ----- Spawning ----- */

/** 0.35 in the lull, 1 building, 1.9 at the peak. */
function pacing(clock: number): number {
  const u = (clock % WAVE_SECONDS) / WAVE_SECONDS;
  if (u < 0.45) return 0.8 + u;
  if (u < 0.75) return 1.9;
  return 0.35;
}

function spawnWaves(w: World, scale: number): void {
  if (w.mem.quiet) return;
  const { threat } = w.stage;
  const clock = w.mem.clock ?? 0;
  const gentle = clock < GENTLE_SECONDS && w.stage.index === 0;
  const easy = firstFarm(w);
  const crowd = 1 + (easy ? 0.8 : 1.25) * Math.max(0, w.players.length - 1);
  const surge = w.mem.surge ? 1.7 : 1;
  const warm = w.stage.index === 0 ? Math.min(1, 0.5 + 0.5 * (clock - GENTLE_SECONDS) / ((easy ? 1.5 : 1) * WARMUP_SECONDS - GENTLE_SECONDS)) : 1;
  const rate = gentle ? 0.9 : (2.4 + threat * 2.9) * pacing(clock) * surge * warm;
  w.mem.budget = Math.min(w.mem.budget + rate * crowd * scale * TICK_DT, 20 + threat * 11);

  const cap = Math.round(Math.min(gentle ? 9 : 30 + threat * 6, 90) * (0.55 + 0.45 * w.players.length) * (surge > 1 ? 1.2 : 1));
  const room = Math.min(w.enemyRoom, cap - w.enemies.length);
  // Boredom guard: with almost nobody left, the next group comes on credit.
  const lonely = w.enemies.length < (gentle ? 2 : (9 + threat * 2.6) * warm) * scale;
  w.mem.gap = (w.mem.gap ?? 0) - TICK_DT;
  const paid = w.mem.budget >= 5 + threat * 0.6;
  if (room > 0 && w.mem.gap <= 0 && (paid || lonely)) {
    const cost = spawnGroup(w, room, gentle);
    w.mem.budget -= cost;
    w.mem.gap = cost > 0 ? (paid ? 0.4 : 1.4) : 0.2;
  }

  w.mem.elite -= TICK_DT * scale;
  if (w.mem.elite <= 0 && w.enemyRoom > 0 && spawnElite(w)) {
    w.mem.elite = Math.max(26, 72 - threat * 4) / (1 + 0.2 * (w.players.length - 1));
  }
}

/** Stragglers are moved ahead of the action instead of trailing behind it for ever. */
function recycle(w: World): void {
  if (w.tick % 10 !== 0) return;
  const { field } = mindOf(w);
  for (const e of w.enemies) {
    if (e.dead || e.boss || e.action === 'windup' || e.action === 'attack') continue;
    const near = w.nearestPlayer(e.x, e.y);
    if (!near) return;
    const d = Math.hypot(near.x - e.x, near.y - e.y);
    if (d < 620 && !(d > 420 && field.distance(e.x, e.y) > 1300)) continue;
    if (seenUpright(w, e.x, e.y)) continue;
    const spot = spawnPoint(w);
    if (!spot) return;
    e.x = spot.x;
    e.y = spot.y;
    e.mem.los = 0;
  }
}

/* ----- Boss ----- */

function wakeBoss(w: World): void {
  const { stage } = w;
  stage.phase = 'boss';
  stage.timer = 0;
  for (const s of stage.shards) s.active = false;
  w.mem.surge = 0;
  const kind = STAGES[stage.index].boss;
  const { x, y } = w.level.bossArena;
  // The cap must never cost the run its boss.
  while (w.enemyRoom <= 0) w.enemies.pop();
  const boss = spawnEnemy(w, kind, x, y);
  if (!boss) return;
  boss.action = 'recover';
  boss.mem.rest = 1.8;
  boss.mem.pat = 0;
  boss.mem.t = 0;
  stage.bossId = boss.id;
  w.emit({ type: 'boss-spawn', kind });
}

function stepBossPhase(w: World): void {
  const { stage } = w;
  const boss = w.enemy(stage.bossId);
  if (!boss) {
    if (w.mem.bossDown) clearStage(w);
    return;
  }
  const near = w.nearestPlayer(boss.x, boss.y);
  const engaged = near !== null && Math.hypot(near.x - boss.x, near.y - boss.y) < HEART_RANGE + 60;
  // During the fight only a trickle; while people are still on their way the night goes on.
  spawnWaves(w, engaged ? 0.25 + 0.3 * stage.index : 0.8);
  recycle(w);
}

function clearStage(w: World): void {
  const { stage } = w;
  stage.phase = 'cleared';
  stage.bossId = 0;
  w.mem.won = 0;
  for (const e of [...w.enemies]) {
    if (!e.dead) killEnemy(w, e, undefined, { source: 0, via: 'proc' });
  }
  for (const p of w.projectiles) if (p.hostile) p.dead = true;
  for (const z of w.zones) if (z.hostile) z.dead = true;
  for (const p of w.players) p.totals.stardust += 12 * (stage.index + 1);
  if (stage.index === STAGES.length - 1) for (const p of w.players) p.totals.stardust += 40 + 35 * w.night;
}

function stepCleared(w: World): void {
  const { stage } = w;
  w.mem.won += TICK_DT;
  if (stage.index >= STAGES.length - 1) {
    if (w.mem.won >= VICTORY_DELAY) w.outcome = 'victory';
    return;
  }
  if (!stage.rift) {
    if (w.mem.won < RIFT_DELAY) return;
    const at = findSpot(w, w.mem.bossX, w.mem.bossY, 0, 40, PLAYER_RADIUS + 6) ?? w.level.bossArena;
    stage.rift = { x: at.x, y: at.y, progress: 0 };
    w.emit({ type: 'rift-open', x: at.x, y: at.y });
    return;
  }
  const { rift } = stage;
  const inside = (p: { x: number; y: number }): boolean => Math.hypot(p.x - rift.x, p.y - rift.y) < RIFT_RADIUS;
  const living = w.livingPlayers();
  // It waits for everybody standing, but not for ever: someone may have gone to make tea.
  const patient = w.mem.won < RIFT_PATIENCE;
  const ready = patient ? living.every(inside) : living.some(inside);
  rift.progress = ready ? rift.progress + TICK_DT / RIFT_SECONDS : Math.max(0, rift.progress - TICK_DT * 2);
  if (rift.progress < 1) return;
  // Nothing earned is left behind on the grass.
  for (const item of w.pickups) {
    if (item.dead) continue;
    if (item.kind === 'chest') for (const p of w.players) queueDraft(w, p, 'mutation');
    else if (item.kind === 'stardust') for (const p of w.players) p.totals.stardust += item.value;
  }
  w.loadStage(stage.index + 1);
}
