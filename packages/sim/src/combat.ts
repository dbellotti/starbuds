import { HURT_IFRAMES } from '@starbuds/shared';

import { onEnemyDeath, scaleIncoming } from './enemies';
import { beforePlayerHurt, beforePlayerDeath, firstBlood, onPlayerHit, onPlayerKill } from './players';
import type { Enemy, HitOptions, Player } from './types';
import type { World } from './world';

/** The ONLY way to hurt an enemy. Returns damage actually dealt. `amount` already includes the player's damage stat. */
export function damageEnemy(w: World, e: Enemy, amount: number, o: HitOptions): number {
  if (e.dead || e.action === 'hidden' || amount <= 0) return 0;
  const source = o.source ? w.player(o.source) : undefined;
  let crit = o.crit ?? false;
  if (source && o.crit === undefined && o.via !== 'dot') {
    crit = firstBlood(source, e) || w.rng.chance(source.stats.critChance);
  }
  let dealt = amount * (crit && source ? source.stats.critDamage : 1);
  dealt = scaleIncoming(w, e, dealt, o);
  if (dealt <= 0) return 0;
  e.sinceHurt = 0;
  const absorbed = Math.min(e.shield, dealt);
  e.shield -= absorbed;
  if (absorbed > 0 && e.shield <= 0) w.fx('ward-break', e.x, e.y, e.radius);
  e.hp -= dealt - absorbed;
  if (o.knockback && !e.boss) {
    const dx = e.x - (o.fromX ?? source?.x ?? e.x);
    const dy = e.y - (o.fromY ?? source?.y ?? e.y);
    const d = Math.hypot(dx, dy) || 1;
    const k = (o.knockback * (source?.stats.knockback ?? 1)) / Math.max(1, e.radius / 12);
    e.kx += (dx / d) * k;
    e.ky += (dy / d) * k;
  }
  w.emit({ type: 'hit', target: e.id, x: e.x, y: e.y, amount: Math.round(dealt), crit, source: o.source });
  if (source) {
    source.totals.damage += dealt;
    source.records[source.records.length - 1].damage += dealt;
    onPlayerHit(w, source, e, dealt, crit, o);
  }
  if (e.hp <= 0 && !e.dead) killEnemy(w, e, source, o);
  return dealt;
}

export function killEnemy(w: World, e: Enemy, source: Player | undefined, o: HitOptions): void {
  e.dead = true;
  w.emit({
    type: 'kill', kind: e.kind, x: e.x, y: e.y, elite: e.elite, awakened: e.awakened, source: source?.id ?? 0
  });
  onEnemyDeath(w, e);
  if (source) {
    source.totals.kills += 1;
    onPlayerKill(w, source, e, o);
  }
}

/** However late it is, nobody goes from full health to the floor in fewer than three blows. */
const WORST_BLOW = 0.36;
/** Friends can pick you up, so a full party may be hit a little harder. Four players: 0.48, still three blows. */
const PARTY_BLOW = 0.04;
export const capBlow = (w: World, p: Player, amount: number): number =>
  Math.min(amount, p.stats.maxHp * (WORST_BLOW + PARTY_BLOW * (w.players.length - 1)));

/** The ONLY way to hurt a player. `attacker` is null for hazards with no living owner. */
export function damagePlayer(w: World, p: Player, amount: number, attacker: Enemy | null, x: number, y: number, via = ''): number {
  if (p.status !== 'alive' || amount <= 0) return 0;
  if (p.iframes > 0 || p.dashT > 0) {
    beforePlayerHurt(w, p, 0, attacker, true);
    return 0;
  }
  let dealt = beforePlayerHurt(w, p, amount * (1 - Math.min(0.6, p.stats.armor)), attacker, false);
  if (dealt <= 0) return 0;
  const absorbed = Math.min(p.shield, dealt);
  p.shield -= absorbed;
  dealt -= absorbed;
  p.hp -= dealt;
  p.totals.taken += dealt;
  const record = p.records[p.records.length - 1];
  const culprit = `${attacker?.kind ?? 'world'}${via && `:${via}`}`;
  record.taken += dealt;
  record.hurtBy[culprit] = (record.hurtBy[culprit] ?? 0) + dealt;
  p.iframes = HURT_IFRAMES;
  w.emit({ type: 'hurt', player: p.id, amount: Math.round(dealt + absorbed), x, y });
  if (p.hp <= 0 && !beforePlayerDeath(w, p)) {
    if (attacker) w.killedBy = attacker.kind;
    p.hp = 0;
    p.status = 'downed';
    record.downs += 1;
    p.revive = 0;
    p.vx = 0;
    p.vy = 0;
    w.emit({ type: 'downed', player: p.id });
  }
  return dealt;
}
