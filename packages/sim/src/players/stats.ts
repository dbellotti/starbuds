import { CLASSES, META_UPGRADES, MUTATIONS, SKILL_NODES, clamp } from '@starbuds/shared';
import type { StatId, StatMods } from '@starbuds/shared';

import type { ModTotals, Player } from '../types';

/** Quiet growth so a hero keeps pace between cards. */
export const LEVEL_DAMAGE = 0.06;
export const LEVEL_HP = 0.02;

function add(totals: ModTotals, mods: StatMods | undefined, times: number): void {
  if (!mods) return;
  for (const key of Object.keys(mods) as StatId[]) totals[key] = (totals[key] ?? 0) + (mods[key] ?? 0) * times;
}

export function sumMods(p: Pick<Player, 'build' | 'ranks'>): ModTotals {
  const totals: ModTotals = {};
  for (const [id, count] of p.build) add(totals, (SKILL_NODES[id] ?? MUTATIONS[id])?.mods, count);
  for (const id of Object.keys(p.ranks)) add(totals, META_UPGRADES[id]?.mods, p.ranks[id]);
  return totals;
}

/** Rebuilds `p.stats` from scratch. Gained max HP is also healed; gained dash charges arrive ready. */
export function recomputeStats(p: Player): void {
  const cls = CLASSES[p.classId];
  const m = sumMods(p);
  const s = p.stats;
  const oldHp = s.maxHp;
  const oldCharges = s.dashCharges;
  const rate = (id: StatId): number => Math.max(0.1, 1 + (m[id] ?? 0));
  const rise = p.level - 1;
  s.damage = rate('damage') * (1 + rise * LEVEL_DAMAGE);
  s.attackSpeed = rate('attackSpeed');
  s.cooldown = rate('cooldown');
  s.area = rate('area');
  s.knockback = rate('knockback');
  s.dashCooldown = rate('dashCooldown');
  s.magnet = rate('magnet');
  s.xpGain = rate('xpGain');
  s.luck = rate('luck');
  s.maxHp = Math.max(1, Math.round((cls.maxHp * (1 + rise * LEVEL_HP) + (m.flatHp ?? 0)) * rate('maxHp')));
  s.moveSpeed = cls.moveSpeed * rate('moveSpeed');
  s.regen = m.regen ?? 0;
  s.armor = clamp(m.armor ?? 0, 0, 0.6);
  s.critChance = clamp(0.05 + (m.critChance ?? 0), 0, 1);
  s.critDamage = 1.75 + (m.critDamage ?? 0);
  s.projectiles = m.projectiles ?? 0;
  s.pierce = m.pierce ?? 0;
  s.dashCharges = (p.classId === 'bat' ? 2 : 1) + (m.dashCharges ?? 0);
  s.lifesteal = m.lifesteal ?? 0;

  if (p.status === 'alive') p.hp = Math.min(s.maxHp, p.hp + Math.max(0, s.maxHp - oldHp));
  p.dashCharges = Math.min(s.dashCharges, p.dashCharges + Math.max(0, s.dashCharges - oldCharges));
  const home = (p.build.get('snake.rampart.5') ?? 0) > 0 ? 0.6 : 1;
  p.secondaryCdMax = (cls.secondary.cooldown * home) / s.cooldown;
  p.secondaryCd = Math.min(p.secondaryCd, p.secondaryCdMax);
}
