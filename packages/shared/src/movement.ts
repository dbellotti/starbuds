import { moveCircle } from './collision';
import { DASH_SPEED, DASH_TIME, PLAYER_RADIUS, TICK_DT } from './constants';
import type { LevelData } from './level';
import type { PlayerInput } from './protocol';

/** The part of a player that client prediction replays. Sim and client MUST share this function. */
export interface MoveState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dashT: number;
  dashX: number;
  dashY: number;
  /** Previous tick's dash button, for edge detection. */
  dashHeld: boolean;
}

/** Returns true on the tick a dash begins. Caller decides whether a charge is available. */
export function stepMovement(
  level: LevelData, s: MoveState, input: PlayerInput, moveSpeed: number, canDash: boolean
): boolean {
  let mx = input.mx;
  let my = input.my;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  let started = false;
  if (input.dash && !s.dashHeld && canDash && s.dashT <= 0) {
    started = true;
    s.dashT = DASH_TIME;
    if (len > 0.1) {
      s.dashX = mx / Math.min(1, len);
      s.dashY = my / Math.min(1, len);
    } else {
      const a = Math.atan2(input.ay - s.y, input.ax - s.x);
      s.dashX = Math.cos(a);
      s.dashY = Math.sin(a);
    }
  }
  s.dashHeld = input.dash;
  if (s.dashT > 0) {
    s.dashT -= TICK_DT;
    s.vx = s.dashX * DASH_SPEED;
    s.vy = s.dashY * DASH_SPEED;
  } else {
    // Snappy but not instant: reaches full speed in about 3 ticks.
    s.vx += (mx * moveSpeed - s.vx) * 0.55;
    s.vy += (my * moveSpeed - s.vy) * 0.55;
    if (Math.abs(s.vx) < 0.5) s.vx = 0;
    if (Math.abs(s.vy) < 0.5) s.vy = 0;
  }
  moveCircle(level, s, s.vx * TICK_DT, s.vy * TICK_DT, PLAYER_RADIUS);
  return started;
}
