import type { BiomeId, ClassId } from '@starbuds/shared';
import { CLASS_COLORS } from '@starbuds/shared';

/**
 * The world is shaded in display (sRGB) space: colours here are what you would pick in a paint program and light
 * simply multiplies them. That keeps 8-bit vertex colours free of banding in a scene that is mostly dark.
 */
export type Rgb = readonly [number, number, number];

export function rgb(hex: number): Rgb {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export interface Palette {
  fog: Rgb;
  sky: Rgb;
  bounce: Rgb;
  key: Rgb;
  /** Multiplies the ground where a cast shadow falls. */
  shadow: Rgb;
  ground: number[];
  patch: number[];
  path: number[];
  tall: number[];
  cliff: number[];
  water: number[];
  shore: number[];
  leaf: number[];
  leaf2: number[];
  bark: number[];
  rock: number[];
  tuft: number[];
  /** Drifting ambience motes. */
  mote: Rgb;
}

/** Towards the light. Low and warm from the front left, so faces that look at the camera are lit. */
export const KEY_DIRECTION: Rgb = [-0.52, 0.66, 0.54];

export const METEOR = 0xa9c4ff;
export const METEOR_TINTS: Rgb[] = [rgb(0x8fd3ff), rgb(0xb7a4ff), rgb(0xe9f2ff), rgb(0x9db4ff), rgb(0xc9b6ff)];
export const HOSTILE: Rgb = rgb(0xff3d8b);
export const HOSTILE_HOT: Rgb = rgb(0xffb3d2);
export const WARM: Rgb = rgb(0xffb45e);
export const HEAL: Rgb = rgb(0x7dff9a);
export const GOLD: Rgb = rgb(0xffd36b);

export const CLASS_RGB: Record<ClassId, Rgb> = {
  hen: rgb(CLASS_COLORS.hen), frog: rgb(CLASS_COLORS.frog), bat: rgb(CLASS_COLORS.bat), snake: rgb(CLASS_COLORS.snake)
};

export const PALETTES: Record<BiomeId, Palette> = {
  farm: {
    fog: rgb(0x211d33), sky: [0.62, 0.64, 0.82], bounce: [0.38, 0.32, 0.36], key: [0.62, 0.5, 0.34],
    shadow: [0.55, 0.53, 0.68],
    ground: [0x414c37, 0x3d4835, 0x465039, 0x404a39], patch: [0x4c4d36, 0x484a35, 0x524e37],
    path: [0x584536, 0x534134, 0x5e4a39, 0x564133], tall: [0x4d4a2f, 0x55502f, 0x484630],
    cliff: [0x46513a, 0x3f4a37], water: [0x2c4a5c, 0x2a4658, 0x2f4f60], shore: [0x7a6a4c, 0x6d6046],
    leaf: [0x5b6b3c, 0x64743f, 0x52633a], leaf2: [0x8a6a36, 0x96703a, 0x7b6135], bark: [0x5a4236, 0x4a3530],
    rock: [0x6d6a6e, 0x605e66, 0x78736f], tuft: [0x74803f, 0x828a48, 0x9a8a4a], mote: rgb(0xffd98a)
  },
  wood: {
    fog: rgb(0x171c2a), sky: [0.56, 0.64, 0.78], bounce: [0.3, 0.31, 0.38], key: [0.6, 0.46, 0.32],
    shadow: [0.5, 0.52, 0.66],
    ground: [0x32403a, 0x2f3c38, 0x37453d, 0x323e3a], patch: [0x3f4236, 0x464236, 0x3b4037],
    path: [0x4c3f36, 0x473a33, 0x524438], tall: [0x48563e, 0x505a3e, 0x425240],
    cliff: [0x31403a, 0x2c3a37], water: [0x26455a, 0x244256, 0x2a4a5f], shore: [0x5c5a4c, 0x524f46],
    leaf: [0x9a5233, 0xa9602f, 0x8a4835, 0xb06f36], leaf2: [0x55663f, 0x4c5d3d, 0x74643a], bark: [0x5b463c, 0x4b3a36],
    rock: [0x6a7070, 0x5d6467, 0x777a75], tuft: [0x5f7448, 0x6d7c4a, 0x8a6b42], mote: rgb(0x9fffd0)
  },
  crater: {
    fog: rgb(0x15111f), sky: [0.6, 0.58, 0.82], bounce: [0.34, 0.27, 0.42], key: [0.66, 0.46, 0.36],
    shadow: [0.5, 0.48, 0.66],
    ground: [0x3b3441, 0x37313d, 0x403845, 0x3a333d], patch: [0x443936, 0x493c36, 0x403639],
    path: [0x4d4041, 0x473b3d, 0x534443], tall: [0x37323f, 0x322e3a, 0x3c3643],
    cliff: [0x5b4c55, 0x52454f, 0x64535a], water: [0x9a86ff, 0xb9c8ff, 0x8178f0], shore: [0x6b5c78, 0x5e5069],
    leaf: [0x4a3f49, 0x54464d], leaf2: [0x4a3f49, 0x54464d], bark: [0x3c3034, 0x33292e],
    rock: [0x62545f, 0x574a57, 0x6e5d64], tuft: [0x6a5a66, 0x594c5c, 0x7a6660], mote: rgb(0xb9b4ff)
  }
};
