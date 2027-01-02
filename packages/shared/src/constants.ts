export const PROTOCOL_VERSION = 15;
/** Fixed simulation rate, identical on server, in the solo worker and in client prediction. */
export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;
/** Remote clients receive one snapshot every N ticks. Solo receives every tick. */
export const SNAPSHOT_EVERY = 2;
export const MAX_PLAYERS = 4;
export const TILE_SIZE = 32;

export const PLAYER_RADIUS = 11;
export const DASH_TIME = 0.18;
export const DASH_SPEED = 520;
export const HURT_IFRAMES = 0.5;
export const PICKUP_RADIUS = 18;
export const BASE_MAGNET = 70;

export const BLEEDOUT_SECONDS = 25;
export const REVIVE_SECONDS = 2.5;
export const REVIVE_RADIUS = 48;
export const SHARD_RADIUS = 90;
export const SHARD_SECONDS = 9;
export const STAGE_SECONDS = 240;
export const RIFT_RADIUS = 44;
export const MAX_ENEMIES = 160;
/** Bleeds one enemy can hold, and how many Arterial asks for. */
export const MAX_BLEEDS = 5;

/** World units visible vertically. Width follows the aspect ratio. */
export const VIEW_HEIGHT = 400;
/** Tall screens see at least this many world units across, and so more of the height. */
export const MIN_VIEW_WIDTH = 520;
/** Width over height of a screen, until the client says otherwise. */
export const USUAL_ASPECT = 16 / 9;

export const CLASS_COLORS = { hen: 0x4ff2e0, frog: 0xff7a3d, bat: 0xb26bff, snake: 0xc8f04a } as const;
export const HOSTILE_COLOR = 0xff3d8b;

/** XP needed to go from `level` to `level + 1`. */
export function xpForLevel(level: number): number {
  return Math.round(10 + level * 14 + level * level * 1.9);
}
