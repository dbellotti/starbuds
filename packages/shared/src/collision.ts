import { TILE_SIZE } from './constants';
import { blocksShots, blocksWalk, tileAt, type LevelData } from './level';
import type { Vec2 } from './math';

function solidAt(level: LevelData, x: number, y: number): boolean {
  return blocksWalk(tileAt(level, x, y));
}

/** True when a circle overlaps any walk-blocking tile. */
export function circleBlocked(level: LevelData, x: number, y: number, r: number): boolean {
  const x0 = Math.floor((x - r) / TILE_SIZE);
  const x1 = Math.floor((x + r) / TILE_SIZE);
  const y0 = Math.floor((y - r) / TILE_SIZE);
  const y1 = Math.floor((y + r) / TILE_SIZE);
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      if (!solidAt(level, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE)) continue;
      const cx = Math.max(tx * TILE_SIZE, Math.min(x, (tx + 1) * TILE_SIZE));
      const cy = Math.max(ty * TILE_SIZE, Math.min(y, (ty + 1) * TILE_SIZE));
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
    }
  }
  return false;
}

/**
 * Moves a circle with wall sliding. Mutates `pos`; returns true if anything was hit.
 * Sub-steps so fast movers cannot tunnel. Used by the sim and by client prediction.
 */
export function moveCircle(level: LevelData, pos: Vec2, dx: number, dy: number, r: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.min(r, TILE_SIZE / 2)));
  const sx = dx / steps;
  const sy = dy / steps;
  // Something already embedded (spawn, knockback edge case) may walk out freely.
  const embedded = circleBlocked(level, pos.x, pos.y, r);
  let hit = false;
  for (let i = 0; i < steps; i += 1) {
    if (sx !== 0) {
      if (embedded ? !solidAt(level, pos.x + sx, pos.y) : !circleBlocked(level, pos.x + sx, pos.y, r)) pos.x += sx;
      else hit = true;
    }
    if (sy !== 0) {
      if (embedded ? !solidAt(level, pos.x, pos.y + sy) : !circleBlocked(level, pos.x, pos.y + sy, r)) pos.y += sy;
      else hit = true;
    }
  }
  return hit;
}

export function shotBlocked(level: LevelData, x: number, y: number): boolean {
  return blocksShots(tileAt(level, x, y));
}
