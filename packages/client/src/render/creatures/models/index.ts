import type { ClassId, EnemyKind } from '@starbuds/shared';

import type { Rig } from '../kit';
import { buildBat } from './bat';
import { buildBoar, buildFox, buildSkunk, buildWeasel } from './beasts';
import { buildHusk, buildRaccoon } from './bipeds';
import { buildHarvester, buildHeart, buildHowler } from './bosses';
import { buildCrow, buildHawk, buildMoth, buildOwl } from './flyers';
import { buildFrog } from './frog';
import { buildHen } from './hen';
import { buildSnake } from './snake';

export const HERO_BUILDERS: Record<ClassId, () => Rig> = { hen: buildHen, frog: buildFrog, bat: buildBat, snake: buildSnake };
export const FOE_BUILDERS: Record<EnemyKind, () => Rig> = {
  crow: buildCrow, fox: buildFox, weasel: buildWeasel, skunk: buildSkunk, hawk: buildHawk, raccoon: buildRaccoon, owl: buildOwl,
  boar: buildBoar, moth: buildMoth, husk: buildHusk, howler: buildHowler, harvester: buildHarvester, heart: buildHeart
};
