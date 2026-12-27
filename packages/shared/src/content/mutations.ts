import type { StatMods } from './stats';

export type Rarity = 'common' | 'rare' | 'epic';
export const RARITY_WEIGHT: Record<Rarity, number> = { common: 70, rare: 25, epic: 6 };

export interface MutationDef {
  id: string;
  name: string;
  description: string;
  rarity: Rarity;
  maxStacks: number;
  /** Per stack. Behaviour beyond mods is keyed on `id` in the sim. */
  mods?: StatMods;
}

const defs: MutationDef[] = [
  { id: 'third-eye', name: 'Third Eye', description: '+7% critical chance', rarity: 'common', maxStacks: 5, mods: { critChance: 0.07 } },
  { id: 'swollen-lobe', name: 'Swollen Lobe', description: '+12% damage', rarity: 'common', maxStacks: 6, mods: { damage: 0.12 } },
  { id: 'twitch', name: 'Twitch', description: '+12% attack speed', rarity: 'common', maxStacks: 5, mods: { attackSpeed: 0.12 } },
  { id: 'extra-hearts', name: 'Extra Heart', description: '+20 max HP', rarity: 'common', maxStacks: 6, mods: { flatHp: 20 } },
  { id: 'long-legs', name: 'Long Legs', description: '+7% move speed', rarity: 'common', maxStacks: 4, mods: { moveSpeed: 0.07 } },
  { id: 'wide-mind', name: 'Wide Mind', description: '+14% area', rarity: 'common', maxStacks: 4, mods: { area: 0.14 } },
  { id: 'quick-study', name: 'Quick Study', description: '+15% ability recharge', rarity: 'common', maxStacks: 4, mods: { cooldown: 0.15 } },
  { id: 'shell', name: 'Calcium Shell', description: '+6% armour', rarity: 'common', maxStacks: 4, mods: { armor: 0.06 } },
  { id: 'lodestone', name: 'Lodestone Gut', description: '+40% pickup radius, +8% XP', rarity: 'common', maxStacks: 3, mods: { magnet: 0.4, xpGain: 0.08 } },
  { id: 'moss-coat', name: 'Moss Coat', description: 'Regenerate 0.8 HP/s', rarity: 'common', maxStacks: 4, mods: { regen: 0.8 } },
  { id: 'extra-tail', name: 'Extra Tail', description: '+1 dash charge', rarity: 'rare', maxStacks: 2, mods: { dashCharges: 1 } },
  { id: 'split-thought', name: 'Split Thought', description: '+1 projectile (or half-strength ghost swing), -10% damage', rarity: 'rare', maxStacks: 3, mods: { projectiles: 1, damage: -0.1 } },
  { id: 'needle-mind', name: 'Needle Mind', description: '+1 pierce (or +12% reach on spears and slams), +8% damage', rarity: 'rare', maxStacks: 3, mods: { pierce: 1, damage: 0.08 } },
  { id: 'psi-leech', name: 'Psi Leech', description: 'Your hits heal 2% of their damage, up to 5 HP/s', rarity: 'rare', maxStacks: 3, mods: { lifesteal: 0.02 } },
  { id: 'hot-coals', name: 'Hot Coals', description: 'Dashing leaves fire for 3 s that deals 24 damage a second', rarity: 'rare', maxStacks: 3 },
  { id: 'frost-breath', name: 'Frost Breath', description: '15% chance on hit to chill: 40% slower for 2 s', rarity: 'rare', maxStacks: 3 },
  { id: 'volatile', name: 'Volatile Remains', description: 'Slain enemies have a 20% chance to explode for 40 damage', rarity: 'rare', maxStacks: 4 },
  { id: 'glass-skull', name: 'Glass Skull', description: '+35% damage, -20% max HP', rarity: 'rare', maxStacks: 2, mods: { damage: 0.35, maxHp: -0.2 } },
  { id: 'satellite', name: 'Satellite', description: 'A shard orbits you, dealing 20 damage on contact', rarity: 'rare', maxStacks: 4 },
  { id: 'grudge', name: 'Grudge', description: 'When hurt, release a nova for 60 damage', rarity: 'rare', maxStacks: 3 },
  { id: 'echo', name: 'Echo Chamber', description: '20% chance for your secondary to cast twice', rarity: 'epic', maxStacks: 3 },
  { id: 'time-debt', name: 'Time Debt', description: 'Every 20 s, enemies and their shots near you slow by 60% for 3 s', rarity: 'epic', maxStacks: 2 },
  { id: 'chain-mind', name: 'Hive Mind', description: 'Your hits share 25% of their damage with 3 other enemies nearby', rarity: 'epic', maxStacks: 2 },
  { id: 'second-meteor', name: 'Second Meteor', description: 'Every 10 s a meteor falls on the nearest enemy for 180 damage', rarity: 'epic', maxStacks: 3 },
  { id: 'overmind', name: 'Overmind', description: '+15% to damage, attack speed, area and recharge', rarity: 'epic', maxStacks: 2, mods: { damage: 0.15, attackSpeed: 0.15, area: 0.15, cooldown: 0.15 } }
];

export const MUTATIONS: Record<string, MutationDef> = Object.fromEntries(defs.map((d) => [d.id, d]));
export const MUTATION_IDS = defs.map((d) => d.id);
