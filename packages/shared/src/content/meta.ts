import type { ClassId } from './classes';
import type { StatMods } from './stats';

export interface MetaUpgradeDef {
  id: string;
  name: string;
  description: string;
  costs: readonly number[];
  /** Per rank. */
  mods?: StatMods;
}

const defs: MetaUpgradeDef[] = [
  { id: 'grain', name: 'Better Grain', description: '+8 max HP per rank', costs: [40, 80, 140, 220, 320], mods: { flatHp: 8 } },
  { id: 'spite', name: 'Barnyard Spite', description: '+4% damage per rank', costs: [50, 100, 170, 260, 380], mods: { damage: 0.04 } },
  { id: 'hooves', name: 'Oiled Hooves', description: '+3% move speed per rank', costs: [60, 130, 220], mods: { moveSpeed: 0.03 } },
  { id: 'focus', name: 'Quiet Mind', description: '+6% ability recharge per rank', costs: [60, 130, 220], mods: { cooldown: 0.06 } },
  { id: 'clover', name: 'Four-Leaf Clover', description: '+12% luck per rank', costs: [80, 160, 280], mods: { luck: 0.12 } },
  { id: 'reroll', name: 'Second Opinion', description: '+1 draft reroll per run, per rank', costs: [100, 200, 350] },
  { id: 'headstart', name: 'Head Start', description: 'Begin each run one level higher, per rank', costs: [150, 300] },
  { id: 'wind', name: 'Third Wind', description: 'One extra self-revive per run', costs: [500] }
];

export const META_UPGRADES: Record<string, MetaUpgradeDef> = Object.fromEntries(defs.map((d) => [d.id, d]));
export const META_IDS = defs.map((d) => d.id);

/** Saved by the client, validated by the host. */
export interface Profile {
  version: 1;
  stardust: number;
  ranks: Record<string, number>;
  /** Highest Night the player may start (1..MAX_NIGHT). */
  nightUnlocked: number;
  runs: number;
  wins: number;
  bestByClass: Partial<Record<ClassId, number>>;
}

export function emptyProfile(): Profile {
  return { version: 1, stardust: 0, ranks: {}, nightUnlocked: 1, runs: 0, wins: 0, bestByClass: {} };
}
