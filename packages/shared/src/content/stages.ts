import type { EnemyKind } from './enemies';

export type BiomeId = 'farm' | 'wood' | 'crater';

export interface StageDef {
  index: number;
  biome: BiomeId;
  name: string;
  subtitle: string;
  boss: EnemyKind;
}

export const STAGES: readonly StageDef[] = [
  { index: 0, biome: 'farm', name: 'Hollow Creek Farm', subtitle: 'The lights in the barn are the wrong colour.', boss: 'howler' },
  { index: 1, biome: 'wood', name: 'The Leaning Orchard', subtitle: 'Every tree points the same way now.', boss: 'harvester' },
  { index: 2, biome: 'crater', name: 'Impact Site', subtitle: 'It is still warm. It is still thinking.', boss: 'heart' }
];
export const MAX_NIGHT = 5;
