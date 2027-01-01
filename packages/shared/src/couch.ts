import { circleBlocked } from './collision';
import { MIN_VIEW_WIDTH, PLAYER_RADIUS, VIEW_HEIGHT } from './constants';
import type { LevelData } from './level';

/** How far apart people sharing one screen may get. Sized so that `couchSpan` never has to shrink them by much. */
export const TETHER_X = 620;
export const TETHER_Y = 340;
/** World units between a hero and the edge of the picture. The HUD needs the room at the bottom. */
const MARGIN_X = 130;
const MARGIN_Y = 115;
/** The camera looks down at an angle, which squashes north and south. */
const SQUASH = 0.82;

interface Spot { x: number; y: number }

/** Height of the view, in world units, that holds everyone on the couch; never closer than playing alone. */
export function couchSpan(heroes: readonly Spot[], aspect: number): number {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const h of heroes) {
    x0 = Math.min(x0, h.x);
    x1 = Math.max(x1, h.x);
    y0 = Math.min(y0, h.y);
    y1 = Math.max(y1, h.y);
  }
  if (x1 < x0) return VIEW_HEIGHT;
  return Math.max(VIEW_HEIGHT, (x1 - x0 + MARGIN_X * 2) / aspect, (y1 - y0) * SQUASH + MARGIN_Y * 2);
}

/** How many times the usual height a lone player sees. 1 for every screen held sideways. */
export const tallness = (aspect: number): number => Math.max(1, MIN_VIEW_WIDTH / aspect / VIEW_HEIGHT);

/** Midpoint of everyone on the couch: where the camera stands. */
export function couchCentre(heroes: readonly Spot[]): Spot {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const h of heroes) {
    x0 = Math.min(x0, h.x);
    x1 = Math.max(x1, h.x);
    y0 = Math.min(y0, h.y);
    y1 = Math.max(y1, h.y);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/**
 * The edge of a shared screen: undoes the part of a move that would leave a friend behind. Only the one who moved is
 * held, so nobody can drag anybody. Sim and client prediction MUST share this function.
 */
export function tether(level: LevelData, p: Spot, from: Spot, mate: Spot): void {
  const x = hold(p.x, from.x, mate.x, TETHER_X);
  const y = hold(p.y, from.y, mate.y, TETHER_Y);
  if (x === p.x && y === p.y) return;
  const clear = !circleBlocked(level, x, y, PLAYER_RADIUS);
  p.x = clear ? x : from.x;
  p.y = clear ? y : from.y;
}

function hold(at: number, from: number, mate: number, limit: number): number {
  // Whoever is already too far out (a revive, a new stage) may stay there, but not go further.
  const most = Math.max(limit, Math.abs(from - mate));
  return Math.max(mate - most, Math.min(mate + most, at));
}
