/** Small DSP toolkit. Pure functions over Float32Array: runs in a worker and in Node. */

export const TAU = Math.PI * 2;

export type Rng = () => number;

/** mulberry32: renders must be reproducible so loops meet exactly at the seam. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export const db = (value: number): number => 10 ** (value / 20);
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** One-pole coefficient for a time constant in seconds. */
export const pole = (seconds: number, sr: number): number => 1 - Math.exp(-1 / Math.max(1, seconds * sr));

/** Residual that removes most aliasing from a saw or pulse edge. */
export function polyBlep(phase: number, inc: number): number {
  if (phase < inc) {
    const t = phase / inc;
    return t + t - t * t - 1;
  }
  if (phase > 1 - inc) {
    const t = (phase - 1) / inc;
    return t * t + t + t + 1;
  }
  return 0;
}

export type BiquadType = 'low' | 'high' | 'band' | 'peak' | 'lowshelf' | 'highshelf';

/** RBJ biquad, transposed direct form II. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;

  constructor(type: BiquadType, freq: number, q: number, sr: number, gainDb = 0) {
    this.set(type, freq, q, sr, gainDb);
  }

  set(type: BiquadType, freq: number, q: number, sr: number, gainDb = 0): void {
    const w = TAU * clamp(freq, 10, sr * 0.48) / sr;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const A = 10 ** (gainDb / 40);
    let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
    if (type === 'low') {
      b1 = 1 - cos; b0 = b2 = b1 / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    } else if (type === 'high') {
      b1 = -(1 + cos); b0 = b2 = -b1 / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    } else if (type === 'band') {
      b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    } else if (type === 'peak') {
      b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
    } else {
      const s = 2 * Math.sqrt(A) * alpha;
      const k = type === 'lowshelf' ? 1 : -1;
      b0 = A * (A + 1 - k * (A - 1) * cos + s);
      b1 = 2 * k * A * (A - 1 - k * (A + 1) * cos);
      b2 = A * (A + 1 - k * (A - 1) * cos - s);
      a0 = A + 1 + k * (A - 1) * cos + s;
      a1 = -2 * k * (A - 1 + k * (A + 1) * cos);
      a2 = A + 1 + k * (A - 1) * cos - s;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }

  tick(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  process(buf: Float32Array, n = buf.length): void {
    const { b0, b1, b2, a1, a2 } = this;
    let { z1, z2 } = this;
    for (let i = 0; i < n; i++) {
      const x = buf[i];
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      buf[i] = y;
    }
    // Flush denormals: they make silent tails very slow on some CPUs.
    this.z1 = Math.abs(z1) < 1e-15 ? 0 : z1;
    this.z2 = Math.abs(z2) < 1e-15 ? 0 : z2;
  }
}

/** Zero-delay state variable filter: safe to sweep every sample. */
export class Svf {
  low = 0;
  band = 0;
  high = 0;
  private s1 = 0;
  private s2 = 0;
  private g = 0;
  private k = 1;
  private d = 1;

  constructor(private readonly sr: number) {}

  set(freq: number, q: number): void {
    this.g = Math.tan(Math.PI * clamp(freq, 10, this.sr * 0.45) / this.sr);
    this.k = 1 / q;
    this.d = 1 / (1 + this.g * (this.g + this.k));
  }

  tick(x: number): void {
    const { g, k, d } = this;
    this.high = (x - (g + k) * this.s1 - this.s2) * d;
    const v1 = g * this.high;
    this.band = v1 + this.s1;
    this.s1 = v1 + this.band;
    const v2 = g * this.band;
    this.low = v2 + this.s2;
    this.s2 = v2 + this.low;
  }
}

/** Scales so the largest sample is `peak`. */
export function normalise(buf: Float32Array, peak: number): Float32Array {
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
  if (max > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / max;
  return buf;
}

export function mixInto(target: Float32Array, source: Float32Array, at: number, gain = 1): void {
  const start = Math.max(0, Math.round(at));
  const n = Math.min(source.length, target.length - start);
  for (let i = 0; i < n; i++) target[start + i] += source[i] * gain;
}

/** Short fades so nothing starts or stops with a click. */
export function deClick(buf: Float32Array, fadeIn: number, fadeOut: number): Float32Array {
  for (let i = 0; i < fadeIn && i < buf.length; i++) buf[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut && i < buf.length; i++) buf[buf.length - 1 - i] *= i / fadeOut;
  return buf;
}
