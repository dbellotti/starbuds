export type EnemyKind =
  | 'crow' | 'fox' | 'weasel' | 'skunk' | 'hawk' | 'raccoon' | 'owl' | 'boar' | 'moth' | 'husk'
  | 'howler' | 'harvester' | 'heart';
export const BOSS_KINDS = ['howler', 'harvester', 'heart'] as const;

export type AffixId = 'blink' | 'warded' | 'volatile' | 'splitting' | 'leech' | 'storm';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  xp: number;
  /** Director spend. 0 = never bought (bosses). */
  cost: number;
  /** First stage index (0-based) and threat at which it may appear. */
  minStage: number;
  minThreat: number;
  behaviour: string;
  awakened: string;
}

const e = (
  kind: EnemyKind, name: string, hp: number, speed: number, radius: number, damage: number, xp: number,
  cost: number, minStage: number, minThreat: number, behaviour: string, awakened: string
): EnemyDef => ({ kind, name, hp, speed, radius, damage, xp, cost, minStage, minThreat, behaviour, awakened });

/** Every attack except contact from crows must have a readable telegraph of at least 0.35 s. */
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  crow: e('crow', 'Carrion Crow', 14, 118, 9, 6, 1, 1, 0, 0, 'Flocks in and pecks on contact.', 'Flock shares a shield until its leader dies.'),
  fox: e('fox', 'Lean Fox', 38, 104, 12, 12, 3, 3, 0, 0, 'Circles, then lunges in a line.', 'Lunges three times, blinking between.'),
  skunk: e('skunk', 'Ditch Skunk', 30, 70, 11, 9, 3, 3, 0, 1, 'Leaves a stinking poison trail; lobs a slow glob.', 'Divides into two when killed. Somehow.'),
  weasel: e('weasel', 'Burrow Weasel', 34, 130, 10, 14, 4, 4, 0, 2, 'Tunnels under you, then erupts.', 'Eruption throws a ring of stones.'),
  raccoon: e('raccoon', 'Bin Bandit', 46, 86, 12, 11, 5, 5, 0, 2, 'Keeps its distance and lobs junk.', 'Steals nearby XP motes and drops double.'),
  hawk: e('hawk', 'Red Hawk', 32, 160, 12, 16, 5, 5, 0, 3, 'Marks a line, then dives along it.', 'Dive leaves a wall of cutting feathers.'),
  boar: e('boar', 'Tusker', 150, 72, 18, 22, 10, 10, 1, 4, 'Long wind-up charge; stuns itself on walls.', 'Front armour: only flanks take full damage.'),
  moth: e('moth', 'Lantern Moth', 58, 104, 11, 24, 4, 4, 1, 4, 'Drifts close, glows, explodes.', 'Explosion leaves a gravity well.'),
  owl: e('owl', 'Hollow Owl', 60, 80, 13, 10, 8, 8, 1, 5, 'Tethers allies with shields; screeches a cone.', 'Revives one fallen enemy every 8 s.'),
  husk: e('husk', 'Scarecrow Husk', 110, 40, 15, 13, 9, 9, 2, 6, 'Plants itself and fires rotating volleys.', 'Teleports when players come close.'),
  howler: e('howler', 'Old Howler', 7800, 92, 30, 19, 120, 0, 0, 0, 'Pounces, howls up crow packs, runs crescent slashes.', 'Below 50%: splits into three phantoms, one real.'),
  harvester: e('harvester', 'The Harvester', 28500, 66, 40, 38, 200, 0, 1, 0, 'Possessed combine. Mowing charges, blade rings, hay-bale bombs.', 'Below 50%: leaves burning rows and charges twice.'),
  heart: e('heart', 'The Heart', 72000, 0, 46, 43, 400, 0, 2, 0, 'The meteor core. Spiral barrages, sweeping beams, gravity pulses, awakened adds.', 'At 66% and 33%: shell breaks, pattern set changes.')
};

export const AFFIXES: Record<AffixId, { name: string; description: string }> = {
  blink: { name: 'Flickering', description: 'Teleports short distances when hit.' },
  warded: { name: 'Warded', description: 'A shield regrows after 4 s without damage.' },
  volatile: { name: 'Volatile', description: 'Explodes 0.8 s after death.' },
  splitting: { name: 'Splitting', description: 'Breaks into two smaller copies.' },
  leech: { name: 'Leeching', description: 'Heals from damage it deals.' },
  storm: { name: 'Stormbound', description: 'Lightning strikes near it every 2 s.' }
};
export const AFFIX_IDS = Object.keys(AFFIXES) as AffixId[];
