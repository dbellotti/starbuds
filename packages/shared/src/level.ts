import { TILE_SIZE } from './constants';
import type { BiomeId } from './content/stages';
import type { Vec2 } from './math';

/** Tile values in `LevelData.tiles`. Anything >= SOLID_FROM blocks movement. */
export const Tile = {
  ground: 0,
  path: 1,
  tall: 2, // tall grass, crops, ash: walkable dressing
  water: 3, // walkable? No: blocks walking, but projectiles fly over.
  fence: 4, // blocks walking, projectiles fly over
  wall: 5, // blocks everything
  void: 6 // outside the map
} as const;
export type TileId = (typeof Tile)[keyof typeof Tile];

export const blocksWalk = (tile: number): boolean => tile >= Tile.water;
export const blocksShots = (tile: number): boolean => tile >= Tile.wall;

/** Decorative or solid set dressing. Solid props are ALSO stamped into `tiles`. */
export interface Prop {
  /** Renderer looks this up per biome, e.g. 'barn', 'silo', 'hay', 'tree', 'crystal'. */
  kind: string;
  /** World position of the prop's base centre. */
  x: number;
  y: number;
  /** 0..1, picks a variant. */
  variant: number;
}

export interface LevelData {
  seed: number;
  stage: number;
  biome: BiomeId;
  width: number;
  height: number;
  /** Row-major, `width * height`. */
  tiles: number[];
  props: Prop[];
  /** All positions in world units; world origin is the map's top-left corner. */
  spawn: Vec2;
  shards: Vec2[];
  bossArena: Vec2;
}

export function tileAt(level: LevelData, x: number, y: number): number {
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) return Tile.void;
  return level.tiles[ty * level.width + tx];
}

export { generateLevel, PROP_SIZE } from './levelgen';
