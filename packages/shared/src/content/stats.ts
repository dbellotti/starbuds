/**
 * Every number an upgrade can change. `mods` on nodes and mutations are ADDED together,
 * then applied to the class base: multiplicative stats use `base * (1 + sum)`.
 */
export type StatId =
  | 'damage' // +% all damage
  | 'attackSpeed' // +% primary rate
  | 'cooldown' // +% secondary/ultimate recharge rate
  | 'maxHp' // +% max HP
  | 'flatHp' // +HP
  | 'regen' // HP per second
  | 'armor' // -% damage taken, soft-capped at 0.6
  | 'moveSpeed' // +%
  | 'critChance' // absolute, 0.05 = 5%
  | 'critDamage' // added to the 1.75x base
  | 'area' // +% radius of areas and melee arcs
  | 'projectiles' // +N projectiles on primary (melee: +N ghost swings)
  | 'pierce' // +N
  | 'knockback' // +%
  | 'dashCharges' // +N
  | 'dashCooldown' // +% dash recharge rate
  | 'magnet' // +% pickup radius
  | 'lifesteal' // fraction of damage dealt
  | 'xpGain' // +%
  | 'luck'; // +% weight for rare drafts and drops

export type StatMods = Partial<Record<StatId, number>>;
