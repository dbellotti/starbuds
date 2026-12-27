import { CLASSES, META_UPGRADES, MUTATIONS, SKILL_NODES } from '@starbuds/shared';
import type { ClassId, Profile, StatId } from '@starbuds/shared';

/** Taken upgrades with their stack counts, in the order they were first taken. */
export function stacksOf(build: readonly string[]): Map<string, number> {
  const stacks = new Map<string, number>();
  for (const id of build) stacks.set(id, (stacks.get(id) ?? 0) + 1);
  return stacks;
}

export const upgradeName = (id: string): string => SKILL_NODES[id]?.name ?? MUTATIONS[id]?.name ?? id;
export const upgradeText = (id: string): string => SKILL_NODES[id]?.description ?? MUTATIONS[id]?.description ?? '';

const pct = (value: number): string => `${Math.round(value * 100)}%`;

/** Same arithmetic as the sim: mods add together, then scale the class base. Conditional effects are not included. */
export function statLines(classId: ClassId, build: readonly string[], profile: Profile): Array<[string, string]> {
  const sum: Partial<Record<StatId, number>> = {};
  const add = (mods: Partial<Record<StatId, number>> | undefined, times = 1): void => {
    for (const [id, value] of Object.entries(mods ?? {}) as Array<[StatId, number]>) sum[id] = (sum[id] ?? 0) + value * times;
  };
  for (const id of build) add(SKILL_NODES[id]?.mods ?? MUTATIONS[id]?.mods);
  for (const [id, rank] of Object.entries(profile.ranks)) add(META_UPGRADES[id]?.mods, rank);
  const of = (id: StatId): number => sum[id] ?? 0;
  const cls = CLASSES[classId];

  const lines: Array<[string, string]> = [
    ['Max HP', String(Math.round((cls.maxHp + of('flatHp')) * (1 + of('maxHp'))))],
    ['Damage', pct(1 + of('damage'))],
    ['Attack speed', pct(1 + of('attackSpeed'))],
    ['Critical chance', pct(0.05 + of('critChance'))],
    ['Critical damage', pct(1.75 + of('critDamage'))],
    ['Area', pct(1 + of('area'))],
    ['Recharge', pct(1 + of('cooldown'))],
    ['Move speed', pct(1 + of('moveSpeed'))],
    ['Armour', pct(Math.min(0.6, of('armor')))]
  ];
  if (of('regen')) lines.push(['Regeneration', `${Number(of('regen').toFixed(1))} HP/s`]);
  if (of('lifesteal')) lines.push(['Life steal', pct(of('lifesteal'))]);
  if (of('luck')) lines.push(['Luck', pct(1 + of('luck'))]);
  return lines;
}
