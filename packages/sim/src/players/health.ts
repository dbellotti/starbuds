import { BLEEDOUT_SECONDS, CLASSES, REVIVE_RADIUS, REVIVE_SECONDS, TICK_DT } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import { slowEnemy, stunEnemy } from '../enemies';
import type { Enemy, Player } from '../types';
import type { World } from '../world';
import { area, blast, has, isUnit, power, stacks } from './common';
import { revengeSlam } from './frog';

export const REVIVED_HP = 0.4;
const LEECH_PER_STACK = 5;

export function healPlayer(w: World, p: Player, amount: number): void {
  if (p.status !== 'alive' || amount <= 0) return;
  const gained = Math.min(amount, p.stats.maxHp - p.hp);
  p.hp += gained;
  if (has(p, 'snake.harvest.5')) p.mem.crop = (p.mem.crop ?? 0) + amount;
  // Trickles pool up so the screen shows one honest number instead of confetti.
  p.mem.healShown = (p.mem.healShown ?? 0) + gained;
  if (p.mem.healShown >= 3) {
    w.emit({ type: 'heal', player: p.id, amount: Math.round(p.mem.healShown) });
    p.mem.healShown = 0;
  }
}

export function leech(w: World, p: Player, dealt: number): void {
  if (p.stats.lifesteal <= 0) return;
  const amount = Math.min(dealt * p.stats.lifesteal, p.mem.leech ?? 0);
  p.mem.leech = (p.mem.leech ?? 0) - amount;
  healPlayer(w, p, amount);
}

export function stepHealth(w: World, p: Player): void {
  const cap = stacks(p, 'psi-leech') * LEECH_PER_STACK;
  if (cap > 0) p.mem.leech = Math.min(cap, (p.mem.leech ?? cap) + cap * TICK_DT);
  p.shieldT = Math.max(0, p.shieldT - TICK_DT);
  if (p.shieldT <= 0) p.shield = 0;

  p.mem.still = p.input.mx === 0 && p.input.my === 0 && p.dashT <= 0 ? (p.mem.still ?? 0) + TICK_DT : 0;
  let regen = p.stats.regen;
  if (p.mem.still >= 1 && has(p, 'snake.rampart.3')) regen *= 2;
  if (regen > 0) {
    p.hp = Math.min(p.stats.maxHp, p.hp + regen * TICK_DT);
    if (has(p, 'snake.harvest.5')) p.mem.crop = (p.mem.crop ?? 0) + regen * TICK_DT;
  }
  if (p.mem.crop > 0) {
    p.mem.cropT = (p.mem.cropT ?? 0) - TICK_DT;
    if (p.mem.cropT <= 0) {
      p.mem.cropT = 0.5;
      const r = 140 * area(p);
      const hit = blast(w, p, p.x, p.y, r, p.mem.crop * 4, 'proc', { crit: false });
      if (hit.length > 0) w.fx('nova', p.x, p.y, r, p.id);
      p.mem.crop = 0;
    }
  }
}

export function beforePlayerHurt(w: World, p: Player, amount: number, attacker: Enemy | null, dodged: boolean): number {
  if (dodged) {
    if (p.dashT > 0 && !p.mem.dodgedThisDash && has(p, 'hen.foresight.3')) {
      p.mem.dodgedThisDash = 1;
      const r = 150 * area(p);
      w.fx('nova', p.x, p.y, r, p.id);
      for (const e of w.enemiesIn(p.x, p.y, r)) slowEnemy(e, 0.6, 2);
    }
    return 0;
  }
  if (attacker && !attacker.dead && has(p, 'frog.ironhide.2')) {
    // Reflects the blow as thrown, so armour never blunts the thorns.
    const thrown = amount / (1 - Math.min(0.6, p.stats.armor));
    damageEnemy(w, attacker, thrown * 2, { source: p.id, via: 'proc', crit: false, knockback: 80 });
  }
  const grudge = stacks(p, 'grudge');
  if (grudge > 0) {
    const r = 120 * area(p);
    w.fx('nova', p.x, p.y, r, p.id);
    blast(w, p, p.x, p.y, r, 60 * grudge * power(p), 'proc', { knockback: 200 });
  }
  return isUnit(p) ? amount * 0.7 : amount;
}

function shove(w: World, p: Player, r: number, force: number): void {
  for (const e of w.enemiesIn(p.x, p.y, r)) {
    stunEnemy(e, 0.7);
    if (e.boss) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
    e.kx += ((e.x - p.x) / d) * force;
    e.ky += ((e.y - p.y) / d) * force;
  }
}

/** Cheapest save first, so a Second Wind is never spent while a node could have answered. */
export function beforePlayerDeath(w: World, p: Player): boolean {
  if (has(p, 'bat.fortune.4') && p.mem.notToday !== w.levelVersion) {
    p.mem.notToday = w.levelVersion;
    p.hp = p.stats.maxHp * 0.4;
    p.iframes = 1.2;
    w.fx('feathers', p.x, p.y, 60, p.id);
    return true;
  }
  if (has(p, 'frog.ironhide.5') && !(p.mem.immovable > 0)) {
    p.mem.immovable = 45;
    p.hp = 1;
    p.iframes = 1.2;
    revengeSlam(w, p);
    return true;
  }
  if (p.winds > 0) {
    p.winds -= 1;
    p.hp = p.stats.maxHp * 0.5;
    p.iframes = 2;
    w.fx('shockwave', p.x, p.y, 190, p.id);
    shove(w, p, 190, 420);
    w.emit({ type: 'revived', player: p.id });
    return true;
  }
  p.bleedout = BLEEDOUT_SECONDS;
  p.dashT = 0;
  p.shield = 0;
  p.action = 'none';
  p.actionT = 0;
  // Nothing half-finished may resume when a friend picks them up.
  for (const key of ['rush', 'sky', 'herd', 'colony', 'ghosts', 'echoT', 'temper', 'ambush']) p.mem[key] = 0;
  return false;
}

export function stepDowned(w: World, p: Player): void {
  p.vx = 0;
  p.vy = 0;
  // Track the button so a dash held through a revive does not fire by itself.
  p.dashHeld = p.input.dash;
  const helpers = w.players.filter(
    (m) => m.status === 'alive' && (m.x - p.x) ** 2 + (m.y - p.y) ** 2 <= REVIVE_RADIUS ** 2
  );
  if (helpers.length === 0) {
    p.revive = Math.max(0, p.revive - TICK_DT / REVIVE_SECONDS);
    p.bleedout -= TICK_DT;
    if (p.bleedout > 0) return;
    p.bleedout = 0;
    p.status = 'dead';
    w.emit({ type: 'died', player: p.id });
    return;
  }
  p.revive += TICK_DT / REVIVE_SECONDS;
  if (p.revive < 1 - 1e-6) return;
  p.status = 'alive';
  p.revive = 0;
  p.bleedout = 0;
  p.hp = p.stats.maxHp * REVIVED_HP;
  p.iframes = 1.5;
  for (const m of helpers) m.totals.revives += 1;
  w.fx('shockwave', p.x, p.y, 110, p.id);
  shove(w, p, 110, 260);
  w.emit({ type: 'revived', player: p.id });
}

/** Ult charge needed right now. Compounds, because damage does too. */
export function ultNeeded(p: Player): number {
  return CLASSES[p.classId].ultCharge * 1.12 ** (p.level - 1);
}
