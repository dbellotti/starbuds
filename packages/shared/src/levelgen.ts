import { TILE_SIZE } from './constants';
import { STAGES } from './content/stages';
import { Tile, type LevelData } from './level';
import { Rng } from './math';

/** Placeholder open field. Replaced by the level design workstream. */
export function generateLevel(seed: number, stage: number): LevelData {
  const rng = new Rng(seed + stage * 7919);
  const width = 72;
  const height = 72;
  const tiles = new Array<number>(width * height).fill(Tile.ground);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const edge = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
      const nearCentre = Math.hypot(x - width / 2, y - height / 2) < 7;
      if (edge || (!nearCentre && rng.chance(0.02))) tiles[y * width + x] = Tile.wall;
    }
  }
  const at = (tx: number, ty: number) => ({ x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE });
  return {
    seed, stage, biome: STAGES[stage].biome, width, height, tiles, props: [],
    spawn: at(36, 36), shards: [at(12, 14), at(60, 20), at(34, 60)], bossArena: at(36, 36)
  };
}
