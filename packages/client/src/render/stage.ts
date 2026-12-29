import type { Decals, Lights } from './decals';
import type { Particles } from './particles';
import type { Shapes } from './shapes';

/** The drawing surfaces every effect writes to. */
export interface Brush {
  shapes: Shapes;
  decals: Decals;
  lights: Lights;
  particles: Particles;
  /** Seconds, freezes with the game. */
  time: number;
  dt: number;
  /** 0.35..1, scales optional particles. */
  density: number;
  /** 1, or less when the player asked for reduced flashing. */
  flash: number;
  /** How much of themselves friendly effects may show right now; see `Calm`. */
  calm: number;
  /** Players whose effects are shown in full: whoever plays on this screen, or the friend being watched. */
  own: readonly number[];
  /** What everybody else's effects are turned down to; see `modest`. */
  modest: number;
  /** Set by `veil`: how many optional particles go with what is being drawn. */
  spray: number;
}

/** Turns everything drawn from here on down to `ground`, and see-through shapes to `air`. Reset with `veil(b, 1)`. */
export function veil(b: Brush, ground: number, air = ground, spray = 1): void {
  b.spray = spray;
  b.shapes.veil(air);
  b.decals.fade = ground;
  b.lights.fade = ground;
}

/** 1 for what the players here do, less for what their friends do. */
export const share = (b: Brush, owner: number): number => (owner === 0 || b.own.includes(owner) ? 1 : b.modest);

/** Steady trickle: how many times something at `rate` per second happens this frame. */
export function trickle(b: Brush, rate: number): number {
  const n = rate * b.density * b.spray * b.dt;
  return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
}

export const rand = (a: number, b: number): number => a + Math.random() * (b - a);

const HOT = [0.96, 1, 1] as const;

function wobble(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** Jagged bolt between two points, redrawn a few times a second so it crackles. */
export function lightning(
  b: Brush, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: readonly [number, number, number],
  width: number, alpha: number, seed: number
): void {
  const length = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const n = Math.max(2, Math.min(9, Math.round(length / 22)));
  const jag = Math.min(16, length * 0.13);
  const tick = Math.floor(b.time * 24) + seed;
  let px = x0;
  let py = y0;
  let pz = z0;
  for (let i = 1; i <= n; i += 1) {
    const t = i / n;
    const k = i === n ? 0 : jag;
    const x = x0 + (x1 - x0) * t + wobble(tick, i) * k;
    const y = y0 + (y1 - y0) * t + wobble(tick, i + 40) * k * 0.6;
    const z = z0 + (z1 - z0) * t + wobble(tick, i + 80) * k;
    const flat = Math.hypot(x - px, z - pz);
    const l = Math.hypot(flat, y - py);
    const yaw = Math.atan2(z - pz, x - px);
    const pitch = Math.atan2(y - py, flat);
    b.shapes.beam.add(px, py, pz, yaw, l, width * 2.6, width * 2.6, c, 1, alpha * 0.32, pitch, 0, 1);
    b.shapes.beam.add(px, py, pz, yaw, l, width, width, HOT, 1, alpha, pitch, 0, 0.3);
    px = x;
    py = y;
    pz = z;
  }
}
