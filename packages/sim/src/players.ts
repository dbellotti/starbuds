import { CLASSES, META_UPGRADES, TICK_DT, USUAL_ASPECT, emptyInput, stepMovement, tether, xpForLevel } from '@starbuds/shared';

import { queueDraft } from './drafts';
import { batDash, batPrimary, batSecondary, batUltimate, stepBat } from './players/bat';
import { act, attackRate, has, stacks, stepAction } from './players/common';
import { frogPrimary, frogSecondary, frogUltimate, stepFrog, stepRush } from './players/frog';
import { stepDowned, stepHealth } from './players/health';
import { henPrimary, henSecondary, henUltimate, stepHen } from './players/hen';
import { inSharedDome, startCoals, stepCoals, stepTimers } from './players/procs';
import { snakePrimary, snakeSecondary, snakeUltimate, stepSidewind } from './players/snake';
import { recomputeStats } from './players/stats';
import type { Player } from './types';
import type { PlayerSetup, World } from './world';

export { beforePlayerDeath, beforePlayerHurt, healPlayer } from './players/health';
export { firstBlood, onPlayerHit, onPlayerKill } from './players/procs';
export { stepOrbitals } from './players/orbitals';
export { recomputeStats } from './players/stats';

const ECHO_DELAY = 0.3;

export function createPlayer(w: World, setup: PlayerSetup): Player {
  const ranks: Record<string, number> = {};
  for (const id of Object.keys(META_UPGRADES)) ranks[id] = setup.ranks[id] ?? 0;
  const p: Player = {
    id: setup.id, name: setup.name, classId: setup.classId, screen: setup.screen ?? 0, away: false, aspect: USUAL_ASPECT, ranks,
    x: w.level.spawn.x, y: w.level.spawn.y, vx: 0, vy: 0, dashT: 0, dashX: 0, dashY: 0, dashHeld: false,
    input: emptyInput(), prev: emptyInput(), aim: 0, status: 'alive', action: 'none', actionT: 0, hp: 0,
    shield: 0, shieldT: 0, iframes: 0, level: 1 + ranks.headstart, xp: 0, primaryCd: 0, secondaryCd: 0,
    secondaryCdMax: 1, dashCharges: 0, dashCd: 0, ult: 0, revive: 0, bleedout: 0,
    winds: (w.alone ? 1 : 0) + ranks.wind, rerolls: ranks.reroll, build: new Map(), buildOrder: [], mem: {},
    stats: {
      damage: 1, attackSpeed: 1, cooldown: 1, area: 1, knockback: 1, dashCooldown: 1, magnet: 1, xpGain: 1, luck: 1,
      maxHp: 0, moveSpeed: 1, regen: 0, armor: 0, critChance: 0, critDamage: 1, projectiles: 0, pierce: 0,
      dashCharges: 0, lifesteal: 0
    },
    totals: { kills: 0, damage: 0, taken: 0, revives: 0, stardust: 0 },
    records: []
  };
  recomputeStats(p);
  for (let level = 2; level <= p.level; level += 1) queueDraft(w, p, level % 2 === 0 ? 'skill' : 'mutation');
  return p;
}

export function grantXp(w: World, p: Player, amount: number): void {
  p.xp += amount * p.stats.xpGain;
  while (p.xp >= xpForLevel(p.level)) {
    p.xp -= xpForLevel(p.level);
    p.level += 1;
    recomputeStats(p);
    w.emit({ type: 'level-up', player: p.id, level: p.level });
    queueDraft(w, p, p.level % 2 === 0 ? 'skill' : 'mutation');
  }
}

export function stepPlayers(w: World): void {
  const tables = w.players.some((p) => has(p, 'snake.harvest.3'));
  for (const p of w.players) {
    if (p.status === 'downed') stepDowned(w, p);
    if (p.status !== 'alive') continue;
    p.mem.shared = tables && inSharedDome(w, p) ? 1 : 0;
    const from = { x: p.x, y: p.y };
    stepAlive(w, p);
    if (!p.screen) continue;
    for (const mate of w.players) {
      if (mate !== p && mate.screen === p.screen && mate.status !== 'dead' && !mate.away) tether(w.level, p, from, mate);
    }
  }
}

function stepAlive(w: World, p: Player): void {
  p.iframes = Math.max(0, p.iframes - TICK_DT);
  p.primaryCd -= TICK_DT;
  p.secondaryCd = Math.max(0, p.secondaryCd - TICK_DT);
  if (p.mem.immovable > 0) p.mem.immovable -= TICK_DT;
  stepAction(p);
  stepHealth(w, p);
  p.aim = Math.atan2(p.input.ay - p.y, p.input.ax - p.x);
  move(w, p);

  stepTimers(w, p);
  if (p.classId === 'hen') stepHen(w, p);
  else if (p.classId === 'frog') stepFrog(w, p);
  else if (p.classId === 'bat') stepBat(w, p);

  if (p.mem.rush) return;
  if (p.input.ultimate && !p.prev.ultimate && p.ult >= 1) castUltimate(w, p);
  if (p.mem.echoT > 0) {
    p.mem.echoT -= TICK_DT;
    if (p.mem.echoT <= 0) castSecondary(w, p, true);
  } else if (p.input.secondary && p.secondaryCd <= 0 && (p.classId !== 'frog' || p.dashT <= 0)) {
    p.secondaryCd = p.secondaryCdMax;
    castSecondary(w, p, false);
    const echo = stacks(p, 'echo');
    if (echo > 0 && w.rng.chance(0.2 * echo)) p.mem.echoT = ECHO_DELAY;
  }
  if (p.input.primary && p.primaryCd <= 0 && !p.mem.rush) castPrimary(w, p);
}

function move(w: World, p: Player): void {
  if (p.dashCharges < p.stats.dashCharges) {
    if (p.dashCd <= 0) p.dashCd = CLASSES[p.classId].dash.cooldown / p.stats.dashCooldown;
    p.dashCd -= TICK_DT;
    if (p.dashCd <= 0) {
      p.dashCd = 0;
      p.dashCharges += 1;
    }
  }
  const x = p.x;
  const y = p.y;
  const wasDashing = p.dashT > 0;
  if (stepMovement(w.level, p, p.input, p.stats.moveSpeed, p.dashCharges > 0)) {
    p.dashCharges -= 1;
    p.mem.dodgedThisDash = 0;
    act(w, p, 'dash');
    startCoals(w, p);
    if (p.classId === 'bat') {
      // The decoy belongs where the dash began.
      const [nx, ny] = [p.x, p.y];
      p.x = x;
      p.y = y;
      batDash(w, p);
      p.x = nx;
      p.y = ny;
    }
  } else if (!wasDashing) return;
  const moved = Math.hypot(p.x - x, p.y - y);
  if (p.mem.rush) stepRush(w, p, moved);
  else {
    stepCoals(w, p, moved);
    if (p.classId === 'snake') stepSidewind(w, p);
  }
}

function castPrimary(w: World, p: Player): void {
  let combo = 0;
  if (p.classId === 'frog') combo = frogPrimary(w, p);
  else {
    // Carry the overshoot so attack speed is exact at 30 ticks a second.
    p.primaryCd = Math.max(p.primaryCd, -TICK_DT) + CLASSES[p.classId].primary.cooldown / attackRate(p);
    if (p.classId === 'hen') henPrimary(w, p);
    else if (p.classId === 'bat') batPrimary(w, p);
    else snakePrimary(w, p);
  }
  act(w, p, 'primary', combo);
}

function castSecondary(w: World, p: Player, echo: boolean): void {
  act(w, p, 'secondary', echo ? 1 : 0);
  if (p.classId === 'hen') henSecondary(w, p);
  else if (p.classId === 'frog') frogSecondary(w, p);
  else if (p.classId === 'bat') batSecondary(w, p);
  else snakeSecondary(w, p, echo);
}

function castUltimate(w: World, p: Player): void {
  p.ult = 0;
  act(w, p, 'ultimate');
  if (p.classId === 'hen') henUltimate(w, p);
  else if (p.classId === 'frog') frogUltimate(w, p);
  else if (p.classId === 'bat') batUltimate(w, p);
  else snakeUltimate(w, p);
}
