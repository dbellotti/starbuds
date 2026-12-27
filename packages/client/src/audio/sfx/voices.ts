import { Biquad, Svf, TAU, lerp, makeRng, midiToHz, polyBlep, smooth } from '../dsp/core';
import { sum } from '../dsp/drums';
import { Plate } from '../dsp/effects';

/** Building blocks for sound effects. All mono unless noted. */

/** Piecewise-linear curve through [time 0..1, value] points. */
export type Curve = Array<[number, number]>;
export function curve(points: Curve, t: number): number {
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, a] = points[i - 1];
      const [t1, b] = points[i];
      return a + (b - a) * (t - t0) / Math.max(1e-6, t1 - t0);
    }
  }
  return points[points.length - 1][1];
}

/** Swept oscillator: zaps, chirps, blips. Frequencies interpolate exponentially. */
export function sweep(sr: number, seconds: number, hz: Curve, amp: Curve, wave: 'sine' | 'saw' | 'square' | 'fm' = 'sine', fm = 0, ratio = 2): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  let phase = 0;
  let mod = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    let f = 0;
    for (let k = 1; k < hz.length; k++) {
      if (t <= hz[k][0] || k === hz.length - 1) {
        f = hz[k - 1][1] * (hz[k][1] / hz[k - 1][1]) ** Math.min(1, (t - hz[k - 1][0]) / Math.max(1e-6, hz[k][0] - hz[k - 1][0]));
        break;
      }
    }
    const inc = f / sr;
    phase += inc;
    if (phase >= 1) phase -= 1;
    mod += inc * ratio;
    const a = curve(amp, t);
    if (wave === 'sine') out[i] = Math.sin(TAU * phase) * a;
    else if (wave === 'fm') out[i] = Math.sin(TAU * phase + fm * a * Math.sin(TAU * mod)) * a;
    else if (wave === 'saw') out[i] = (2 * phase - 1 - polyBlep(phase, inc)) * a;
    else out[i] = (phase < 0.5 ? 1 : -1) * a;
  }
  return out;
}

/** Air through a moving band-pass: whooshes, wings, blades. */
export function whoosh(sr: number, seconds: number, hz: Curve, amp: Curve, q: number, seed: number): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  const rng = makeRng(seed);
  const svf = new Svf(sr);
  for (let i = 0; i < n; i++) {
    if ((i & 15) === 0) svf.set(curve(hz, i / n), q);
    svf.tick(rng() * 2 - 1);
    out[i] = svf.band * curve(amp, i / n);
  }
  return out;
}

/** Random clicks through a resonance: debris, sparks, straw, feathers. */
export function crackle(sr: number, seconds: number, perSecond: Curve, lo: number, hi: number, decay: number, seed: number): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  const rng = makeRng(seed);
  for (let i = 0; i < n; i++) {
    if (rng() < curve(perSecond, i / n) / sr) {
      const f = lo * (hi / lo) ** rng();
      const a = 0.3 + 0.7 * rng();
      const w = TAU * f / sr;
      const life = decay * (0.5 + rng());
      const count = Math.min(n - i, Math.floor(life * 6 * sr));
      for (let k = 0; k < count; k++) out[i + k] += Math.sin(w * k) * a * Math.exp(-k / (life * sr));
    }
  }
  return out;
}

export interface Throat {
  seconds: number;
  hz: Curve;
  amp: Curve;
  /** Formants: [Hz at start, Hz at end, Q, level]. */
  formants: Array<[number, number, number, number]>;
  /** Breath mixed into the voice, 0..1. */
  breath: number;
  /** Rough subharmonic flutter: depth 0..1 and Hz. */
  growl: [number, number];
  seed: number;
}

/** An animal voice: glottal buzz and breath through moving formants. */
export function throat(sr: number, spec: Throat): Float32Array {
  const n = Math.floor(spec.seconds * sr);
  const out = new Float32Array(n);
  const rng = makeRng(spec.seed);
  const filters = spec.formants.map(() => new Svf(sr));
  let phase = 0;
  let jitter = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    if ((i & 63) === 0) {
      jitter += 0.3 * ((rng() - 0.5) * 0.06 - jitter);
      spec.formants.forEach(([a, b, q], k) => filters[k].set(lerp(a, b, smooth(t)), q));
    }
    const inc = curve(spec.hz, t) * (1 + jitter) / sr;
    phase += inc;
    if (phase >= 1) phase -= 1;
    const buzz = 2 * phase - 1 - polyBlep(phase, inc);
    const rough = 1 - spec.growl[0] * (0.5 + 0.5 * Math.sin(TAU * spec.growl[1] * i / sr + 3 * Math.sin(TAU * spec.growl[1] * 0.37 * i / sr)));
    const x = (buzz * (1 - spec.breath) + (rng() * 2 - 1) * spec.breath) * rough;
    let y = x * 0.08;
    for (let k = 0; k < filters.length; k++) {
      filters[k].tick(x);
      y += filters[k].band * spec.formants[k][3];
    }
    out[i] = y * curve(spec.amp, t);
  }
  return out;
}

/** Glassy bell in tune with the music. */
export function bell(sr: number, seconds: number, midi: number, decay: number, shimmer = 0.4): Float32Array {
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  const w = TAU * midiToHz(midi) / sr;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const e = Math.exp(-t / decay);
    out[i] = (Math.sin(w * i + shimmer * 2.2 * e * e * Math.sin(w * 3.01 * i)) + 0.3 * shimmer * Math.sin(w * 2.003 * i) * e) * e * Math.min(1, i / 24);
  }
  return out;
}

export function filtered(buf: Float32Array, sr: number, ...bands: Array<ConstructorParameters<typeof Biquad> extends [infer T, ...unknown[]] ? [T, number, number, number?] : never>): Float32Array {
  for (const [type, hz, q, gain] of bands) new Biquad(type, hz, q, sr, gain ?? 0).process(buf);
  return buf;
}

export function drive(buf: Float32Array, amount: number): Float32Array {
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * amount);
  return buf;
}

export function layers(sr: number, seconds: number, ...parts: Array<[Float32Array, number, number?]>): Float32Array {
  return sum(new Float32Array(Math.floor(seconds * sr)), ...parts.map(([buf, gain, at]): [Float32Array, number, number] => [buf, gain, Math.floor((at ?? 0) * sr)]));
}

/** Prints a room onto a sound. Returns [left, right]. */
export function room(dry: Float32Array, sr: number, wet: number, t60: number, damp = 4500): [Float32Array, Float32Array] {
  const left = Float32Array.from(dry);
  const right = Float32Array.from(dry);
  new Plate(sr, t60, damp, 0.008).process(dry, left, right, dry.length, wet);
  return [left, right];
}
