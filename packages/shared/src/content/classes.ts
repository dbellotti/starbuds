import type { StatMods } from './stats';

export type ClassId = 'hen' | 'frog' | 'bat' | 'snake';
export const CLASS_IDS: readonly ClassId[] = ['hen', 'frog', 'bat', 'snake'];

export interface AbilityDef {
  name: string;
  description: string;
  /** Seconds. Primary: time between attacks. Ultimate: charge is by damage dealt, see `ultCharge`. */
  cooldown: number;
  damage: number;
}

export interface SkillNode {
  /** `<class>.<branch>.<tier>`, e.g. `hen.storm.3`. */
  id: string;
  name: string;
  description: string;
  tier: 1 | 2 | 3 | 4 | 5;
  /** Plain stat changes. Anything the description promises beyond this is behaviour keyed on `id`. */
  mods?: StatMods;
}

export interface SkillBranch {
  id: string;
  name: string;
  blurb: string;
  nodes: readonly SkillNode[];
}

export interface ClassDef {
  id: ClassId;
  hero: string;
  title: string;
  blurb: string;
  maxHp: number;
  moveSpeed: number;
  primary: AbilityDef;
  secondary: AbilityDef;
  dash: { name: string; description: string; cooldown: number };
  ultimate: AbilityDef;
  /** Damage that must be dealt to fill the ultimate at level 1; grows 12% per level, compounding. */
  ultCharge: number;
  branches: readonly SkillBranch[];
}

function branch(
  cls: ClassId,
  id: string,
  name: string,
  blurb: string,
  nodes: Array<[string, string, StatMods?]>
): SkillBranch {
  return {
    id,
    name,
    blurb,
    nodes: nodes.map(([nodeName, description, mods], index) => ({
      id: `${cls}.${id}.${index + 1}`,
      name: nodeName,
      description,
      tier: (index + 1) as SkillNode['tier'],
      mods
    }))
  };
}

export const CLASSES: Record<ClassId, ClassDef> = {
  hen: {
    id: 'hen',
    hero: 'Clementine',
    title: 'Oracle',
    blurb: 'Laid an egg the night of the crash. The egg was correct about everything.',
    maxHp: 122,
    moveSpeed: 150,
    primary: { name: 'Psi Bolt', description: 'Fast bolts of thought. Hold to keep firing.', cooldown: 0.28, damage: 16 },
    secondary: { name: 'Gravity Egg', description: 'Lob an egg that drags enemies in for 1 s, then bursts.', cooldown: 5, damage: 60 },
    dash: { name: 'Flutter', description: 'A panicked hop through danger.', cooldown: 1.3 },
    ultimate: { name: 'Skyfall', description: 'Twelve meteor fragments hammer the area around your cursor over 2.5 s.', cooldown: 0, damage: 70 },
    ultCharge: 900,
    branches: [
      branch('hen', 'storm', 'Storm', 'Lightning finds friends.', [
        ['Static Feathers', 'Bolts arc to 1 nearby enemy for 60% damage.'],
        ['Thunderhead', '+15% damage. Arcs reach 1 more enemy.', { damage: 0.15 }],
        ['Overcharge', 'Every 8th bolt is a thunderbolt: triple damage in a small blast.'],
        ['Conductive Yolk', 'Gravity Egg shocks everything inside it four times a second for 20% of its damage.'],
        ['Eye of the Storm', 'A storm follows you, striking a random nearby enemy 3 times a second for 100% bolt damage.']
      ]),
      branch('hen', 'brood', 'Brood', 'Never fight alone. Hatch more.', [
        ['First Hatchling', 'A psi chick orbits you and fires at nearby enemies for 80% bolt damage.'],
        ['Full Nest', '+1 chick. +25 max HP.', { flatHp: 25 }],
        ['Hard Boiled', 'Chicks block one enemy projectile each, every 6 s.'],
        ['Scramble', 'Gravity Egg bursts into 5 homing eggs for 35% of its damage each.'],
        ['Mother of Stars', '+2 chicks, and chicks copy your thunderbolts, crits and pierce.']
      ]),
      branch('hen', 'foresight', 'Foresight', 'You already dodged that.', [
        ['Beady Eye', '+10% critical chance.', { critChance: 0.1 }],
        ['Threaded Shot', 'Bolts pierce 1 more enemy. +20% attack speed.', { pierce: 1, attackSpeed: 0.2 }],
        ['Seen It Before', 'Dashing through an attack slows nearby enemies by 60% for 2 s.'],
        ['Inevitable', 'Critical hits reduce the Gravity Egg cooldown by 0.4 s.'],
        ['Foretold', '+50% critical damage. The first hit on every enemy is always a critical.', { critDamage: 0.5 }]
      ])
    ]
  },
  frog: {
    id: 'frog',
    hero: 'Bramble',
    title: 'Breaker',
    blurb: 'Swallowed a piece of the meteor. Thought it was a fly. Regrets nothing.',
    maxHp: 128,
    moveSpeed: 148,
    primary: { name: 'Skullcrack', description: 'A three-hit spear combo. The third hit slams an area for double damage.', cooldown: 0.36, damage: 17 },
    secondary: { name: 'Bullrush', description: 'An unstoppable charge that carries enemies along. Hitting a wall stuns them.', cooldown: 6.5, damage: 45 },
    dash: { name: 'Hop', description: 'A short, rude hop through anything.', cooldown: 1.5 },
    ultimate: { name: 'Plague', description: 'A phantom army of frogs tramples a wide lane toward your cursor.', cooldown: 0, damage: 160 },
    ultCharge: 1000,
    branches: [
      branch('frog', 'quake', 'Quake', 'The ground takes your side.', [
        ['Aftershock', 'Combo slams send out a shockwave for 60% of their damage.'],
        ['Wide Stance', '+20% area. +20% knockback.', { area: 0.2, knockback: 0.2 }],
        ['Fault Line', 'Bullrush leaves cracked ground dealing 30% of its damage twice a second for 3 s.'],
        ['Tremor Sense', 'Slams stun for 0.6 s.'],
        ['Continental', 'Every combo hit slams.']
      ]),
      branch('frog', 'frenzy', 'Frenzy', 'Stop thinking. Start swinging.', [
        ['Bad Temper', 'Each hit grants +5% attack speed for 3 s, up to 10 stacks.'],
        ['Red Mist', '+20% damage while below half health. +8% damage.', { damage: 0.08 }],
        ['Second Helping', 'Kills heal 1 HP.'],
        ['Headlong', 'Bullrush resets if it kills.'],
        ['Absolute Unit', 'At 10 Bad Temper stacks: +50% damage, +40% area and you take 30% less damage.']
      ]),
      branch('frog', 'ironhide', 'Ironhide', 'Hit me. See what happens.', [
        ['Thick Skin', '+25 max HP. +6% armour.', { flatHp: 25, armor: 0.06 }],
        ['Brambles', 'Attackers take 400% of the damage they deal.'],
        ['Stubborn', 'Gain a shield of 18% max HP when Bullrush hits, for 5 s.'],
        ['Taunt', 'The third combo hit taunts nearby enemies. +8% armour.', { armor: 0.08 }],
        ['Immovable', 'Once every 45 s, survive a killing blow with 1 HP and release a slam for 300% damage.']
      ])
    ]
  },
  bat: {
    id: 'bat',
    hero: 'Vesper',
    title: 'Shade',
    blurb: 'Heard the meteor coming three days early. Told nobody. Wanted to see.',
    maxHp: 96,
    moveSpeed: 168,
    primary: { name: 'Mind Knives', description: 'A tight fan of three short-range blades that pierce once.', cooldown: 0.34, damage: 10 },
    secondary: { name: 'Phase Dive', description: 'Teleport to your cursor and slash everything there. Always crits.', cooldown: 4.5, damage: 48 },
    dash: { name: 'Flit', description: 'Two charges. Bats do not walk.', cooldown: 1.7 },
    ultimate: { name: 'Colony', description: 'Nine shadow bats strike the enemies near you, spreading out first. Repeat strikes deal half.', cooldown: 0, damage: 85 },
    ultCharge: 850,
    branches: [
      branch('bat', 'shadow', 'Shadow', 'Be somewhere else.', [
        ['Afterimage', 'Dashing leaves a decoy that enemies attack for 2 s.'],
        ['Soft Wings', '+10% move speed. +20% dash recharge.', { moveSpeed: 0.1, dashCooldown: 0.2 }],
        ['Rude Awakening', 'Decoys explode for 900% knife damage.'],
        ['Hunter', 'A kill with Phase Dive resets its cooldown.'],
        ['Unseen', 'After a dash you are untouchable for 0.5 s and your next attack deals triple damage.']
      ]),
      branch('bat', 'rend', 'Rend', 'It is not deep. There are just many.', [
        ['Rake', 'Knives bleed: 150% extra damage over 3 s, stacking 5 times.'],
        ['Sharpened', '+1 knife. +8% attack speed.', { projectiles: 1, attackSpeed: 0.08 }],
        ['Arterial', 'Enemies with 5 bleeds take +25% damage from everyone.'],
        ['Exsanguinate', 'Phase Dive consumes bleeds, dealing their remaining damage twice.'],
        ['Red Moon', 'Bleeding enemies burst on death, spreading 3 bleeds nearby.']
      ]),
      branch('bat', 'fortune', 'Fortune', 'It cannot see the odds. It can hear them.', [
        ['Lucky Echo', '+14% critical chance. +20% luck.', { critChance: 0.14, luck: 0.2 }],
        ['Pickpocket', 'Critical hits have a 20% chance to drop an extra mote of XP.'],
        ['Loaded Dice', 'Critical hits have a 25% chance to strike again for 50% damage.'],
        ['Not Today', 'Once per stage, a killing blow heals you to 40% instead.'],
        ['Jackpot', 'Every 7th critical hit deals 777% damage.']
      ])
    ]
  },
  snake: {
    id: 'snake',
    hero: 'Marrow',
    title: 'Warden',
    blurb: 'Cold blood, warm heart. Can taste gravity now. Says it tastes like pennies.',
    maxHp: 120,
    moveSpeed: 142,
    primary: { name: 'Mind Slam', description: 'Rip up debris and drop it on your cursor.', cooldown: 0.62, damage: 22 },
    secondary: { name: 'Bulwark Dome', description: 'A 4 s dome that stops projectiles and heals allies 5 HP/s.', cooldown: 10, damage: 0 },
    dash: { name: 'Sidewind', description: 'Slides through a crowd and knocks small enemies over.', cooldown: 1.7 },
    ultimate: { name: 'Event Horizon', description: 'A black hole swallows a huge area for 3.5 s, then collapses.', cooldown: 0, damage: 220 },
    ultCharge: 1000,
    branches: [
      branch('snake', 'gravity', 'Gravity', 'Everything comes to you.', [
        ['Heavy Thoughts', 'Mind Slam pulls enemies toward its centre first.'],
        ['Mass Driver', '+20% area. +10% damage.', { area: 0.2, damage: 0.1 }],
        ['Orbit', 'Two boulders circle you, dealing 60% damage on contact.'],
        ['Crushing Depth', 'Enemies near the centre of a slam take +60% damage.'],
        ['Singularity', 'Every 5th Mind Slam leaves a small black hole for 2 s that collapses for 150% damage.']
      ]),
      branch('snake', 'harvest', 'Harvest', 'Everybody eats.', [
        ['Forager', 'Enemies have a 4% chance to drop a berry that heals 15 HP. Luck helps.'],
        ['Seconds', '+1.2 HP/s. Berries heal the whole team.', { regen: 1.2 }],
        ['Shared Table', 'You and your allies deal +25% damage inside your dome.'],
        ['Compost', 'Mind Slam kills sprout a spore cloud: 50% damage twice a second for 3 s.'],
        ['Bumper Crop', 'When you heal, even at full health, nearby enemies take 4 times that amount as damage.']
      ]),
      branch('snake', 'rampart', 'Rampart', 'This is my rock.', [
        ['Reinforced', 'The dome lasts 2 s longer. +20 max HP.', { flatHp: 20 }],
        ['Return to Sender', 'The dome reflects projectiles for 300% damage.'],
        ['Shed Skin', '+10% armour. +1 HP/s. Standing still for 1 s doubles your regeneration.', { armor: 0.1, regen: 1 }],
        ['Shockwall', 'The dome pulses every second for 60% of Mind Slam damage and pushes enemies out.'],
        ['Mobile Home', 'The dome follows you, and its cooldown is 40% shorter.']
      ])
    ]
  }
};

export const SKILL_NODES: Record<string, SkillNode & { classId: ClassId; branchId: string }> = Object.fromEntries(
  Object.values(CLASSES).flatMap((cls) =>
    cls.branches.flatMap((b) => b.nodes.map((node) => [node.id, { ...node, classId: cls.id, branchId: b.id }]))
  )
);
