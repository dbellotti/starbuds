import { Biquad, Svf, TAU, makeRng, normalise, smooth, type BiquadType } from './core';

export type DrumId =
  | 'kick' | 'kick-heavy' | 'brush' | 'brush-sweep' | 'snare' | 'snare-heavy' | 'rim' | 'hat' | 'hat-open' | 'ride' | 'crash'
  | 'tom-low' | 'tom-mid' | 'tom-high' | 'stomp' | 'clap' | 'shaker' | 'tambourine' | 'anvil' | 'impact' | 'riser' | 'heartbeat';

const seconds: Record<DrumId, number> = {
  kick: 0.35, 'kick-heavy': 0.6, brush: 0.22, 'brush-sweep': 0.34, snare: 0.35, 'snare-heavy': 0.55, rim: 0.1, hat: 0.08,
  'hat-open': 0.4, ride: 0.9, crash: 2.6, 'tom-low': 0.7, 'tom-mid': 0.55, 'tom-high': 0.45, stomp: 0.35, clap: 0.3,
  shaker: 0.11, tambourine: 0.22, anvil: 0.7, impact: 2.4, riser: 2, heartbeat: 0.45
};

/** Struck-object partials: [ratio, level, decay seconds]. */
export function modal(sr: number, n: number, base: number, partials: Array<[number, number, number]>, seed: number): Float32Array {
  const rng = makeRng(seed);
  const out = new Float32Array(n);
  for (const [ratio, level, decay] of partials) {
    const w = TAU * base * ratio / sr;
    if (w > Math.PI * 0.95) continue;
    const start = rng() * TAU;
    const k = Math.exp(-1 / (decay * sr));
    let env = level;
    for (let i = 0; i < n; i++) {
      out[i] += Math.sin(start + w * i) * env;
      env *= k;
    }
  }
  return out;
}

export function noiseHit(
  sr: number, n: number, decay: number, filters: Array<[BiquadType, number, number, number?]>, seed: number, attack = 0.0005
): Float32Array {
  const rng = makeRng(seed);
  const out = new Float32Array(n);
  const k = Math.exp(-1 / (decay * sr));
  let env = 1;
  for (let i = 0; i < n; i++) {
    out[i] = (rng() * 2 - 1) * env * Math.min(1, i / (attack * sr + 1));
    if (i > attack * sr) env *= k;
  }
  for (const [type, freq, q, gain] of filters) new Biquad(type, freq, q, sr, gain ?? 0).process(out);
  return out;
}

/** Falling sine: the body of every kick, tom and thud. */
export function thud(sr: number, n: number, top: number, bottom: number, sweep: number, decay: number): Float32Array {
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (bottom + (top - bottom) * Math.exp(-t / sweep)) / sr;
    out[i] = Math.sin(TAU * phase) * Math.exp(-t / decay) * Math.min(1, i / 20);
  }
  return out;
}

export function sum(target: Float32Array, ...parts: Array<[Float32Array, number, number?]>): Float32Array {
  for (const [source, gain, at] of parts) {
    const offset = at ?? 0;
    for (let i = 0; i < source.length && i + offset < target.length; i++) target[i + offset] += source[i] * gain;
  }
  return target;
}

const METAL: Array<[number, number, number]> = [
  [1, 0.6, 0.4], [1.342, 0.5, 0.35], [1.503, 0.5, 0.4], [1.808, 0.4, 0.3], [2.17, 0.45, 0.35], [2.66, 0.4, 0.3], [3.31, 0.35, 0.25], [4.02, 0.3, 0.2]
];

export function drum(sr: number, id: DrumId, vel: number, variant: number): Float32Array {
  const seed = variant * 101 + id.length * 7 + id.charCodeAt(0) + 1;
  const n = Math.floor(seconds[id] * sr);
  const out = new Float32Array(n);
  const wobble = 1 + (makeRng(seed)() - 0.5) * 0.05;
  const bright = 0.55 + 0.45 * vel;
  switch (id) {
    case 'kick':
      sum(out, [thud(sr, n, 135, 52, 0.028, 0.11), 1], [noiseHit(sr, n, 0.006, [['band', 1900 * bright, 0.8]], seed), 0.5], [noiseHit(sr, n, 0.03, [['low', 210, 0.7]], seed + 1), 0.9]);
      break;
    case 'kick-heavy':
      sum(out, [thud(sr, n, 230, 44, 0.03, 0.17), 1.25], [noiseHit(sr, n, 0.004, [['band', 3400, 0.7]], seed), 0.8], [noiseHit(sr, n, 0.04, [['low', 300, 0.7]], seed + 1), 0.8]);
      for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.8);
      break;
    case 'brush':
      sum(out, [noiseHit(sr, n, 0.045, [['band', 2700 * bright * wobble, 0.55], ['high', 700, 0.7]], seed, 0.004), 1], [thud(sr, n, 230, 175, 0.02, 0.04), 0.35]);
      break;
    case 'brush-sweep': {
      const sweep = noiseHit(sr, n, 0.4, [['band', 3300 * wobble, 0.8], ['high', 1200, 0.7]], seed, 0.05);
      for (let i = 0; i < n; i++) out[i] = sweep[i] * Math.sin(Math.PI * i / n) ** 1.4;
      break;
    }
    case 'snare':
      sum(out, [noiseHit(sr, n, 0.085, [['high', 1100, 0.7], ['peak', 3600, 0.8, 4], ['low', 9500, 0.7]], seed), 0.8], [thud(sr, n, 290, 188, 0.015, 0.075), 0.75], [thud(sr, n, 420, 331, 0.01, 0.04), 0.3]);
      break;
    case 'snare-heavy':
      sum(out, [noiseHit(sr, n, 0.13, [['high', 600, 0.7], ['peak', 2400, 0.8, 4], ['low', 10000, 0.7]], seed), 1], [thud(sr, n, 330, 165, 0.02, 0.11), 1], [noiseHit(sr, n, 0.004, [['band', 4500, 0.7]], seed + 3), 1]);
      for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.5);
      break;
    case 'rim':
      sum(out, [modal(sr, n, 820 * wobble, [[1, 0.8, 0.014], [2.1, 0.6, 0.01], [3.4, 0.4, 0.006]], seed), 1], [noiseHit(sr, n, 0.003, [['high', 2000, 0.7]], seed), 0.6]);
      break;
    case 'hat':
      sum(out, [noiseHit(sr, n, 0.017 + 0.01 * vel, [['high', 6800, 0.8], ['peak', 9000 * wobble, 1.5, 5]], seed), 1]);
      break;
    case 'hat-open':
      sum(out, [noiseHit(sr, n, 0.13, [['high', 6200, 0.8], ['peak', 8600, 1.5, 5]], seed), 1]);
      break;
    case 'ride':
      sum(out, [modal(sr, n, 2380, METAL, seed), 0.28], [noiseHit(sr, n, 0.25, [['high', 7000, 0.7]], seed), 0.35], [noiseHit(sr, n, 0.004, [['band', 5000, 1]], seed + 1), 0.8]);
      break;
    case 'crash':
      sum(out, [noiseHit(sr, n, 0.75, [['high', 3400, 0.6], ['peak', 7400, 0.8, 4]], seed, 0.002), 1], [modal(sr, n, 1710, METAL, seed), 0.12]);
      break;
    case 'tom-low':
    case 'tom-mid':
    case 'tom-high': {
      const pitch = id === 'tom-low' ? 78 : id === 'tom-mid' ? 112 : 158;
      sum(out, [thud(sr, n, pitch * 1.7, pitch, 0.04, 0.19), 1], [noiseHit(sr, n, 0.02, [['band', 1400, 0.7]], seed), 0.5], [noiseHit(sr, n, 0.09, [['low', 500, 0.7]], seed + 1), 0.4]);
      break;
    }
    case 'stomp':
      // A boot on a hollow porch.
      sum(out, [thud(sr, n, 120, 66, 0.02, 0.07), 1], [modal(sr, n, 148 * wobble, [[1, 0.6, 0.05], [1.62, 0.4, 0.035], [2.7, 0.3, 0.02], [4.4, 0.15, 0.012]], seed), 0.7], [noiseHit(sr, n, 0.012, [['low', 1500, 0.7]], seed), 0.9]);
      break;
    case 'clap':
      for (const [index, at] of [0, 0.011, 0.021, 0.034].entries()) {
        const jitter = Math.floor((at + makeRng(seed + index)() * 0.004) * sr);
        sum(out, [noiseHit(sr, n, index === 3 ? 0.07 : 0.008, [['band', 1450 * wobble, 0.9], ['peak', 2600, 1, 5]], seed + index), index === 3 ? 0.8 : 0.9, jitter]);
      }
      break;
    case 'shaker': {
      const grains = noiseHit(sr, n, 0.03, [['high', 4600, 0.8], ['peak', 7200 * wobble, 1.2, 4]], seed, 0.018);
      sum(out, [grains, 1]);
      break;
    }
    case 'tambourine':
      sum(out, [modal(sr, n, 5300 * wobble, [[1, 0.5, 0.06], [1.13, 0.5, 0.05], [1.31, 0.4, 0.07], [1.62, 0.4, 0.04], [2.1, 0.3, 0.04]], seed), 0.4], [noiseHit(sr, n, 0.05, [['high', 6500, 0.8]], seed), 0.8]);
      break;
    case 'anvil':
      sum(out, [modal(sr, n, 610 * wobble, [[1, 0.7, 0.12], [2.76, 0.6, 0.16], [4.07, 0.4, 0.1], [5.4, 0.5, 0.08], [8.93, 0.3, 0.05]], seed), 0.7], [noiseHit(sr, n, 0.01, [['band', 3000, 0.7]], seed), 1], [thud(sr, n, 300, 110, 0.02, 0.05), 0.5]);
      break;
    case 'impact':
      sum(out, [thud(sr, n, 150, 31, 0.09, 0.62), 1], [noiseHit(sr, n, 0.5, [['low', 420, 0.7]], seed), 0.7], [noiseHit(sr, n, 0.02, [['band', 1800, 0.6]], seed + 1), 0.9], [noiseHit(sr, n, 0.8, [['high', 3500, 0.6]], seed + 2, 0.003), 0.22]);
      for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.4);
      break;
    case 'riser': {
      const rng = makeRng(seed);
      const svf = new Svf(sr);
      for (let i = 0; i < n; i++) {
        const p = i / n;
        if ((i & 31) === 0) svf.set(500 * 2 ** (p * 3.6), 1.4);
        svf.tick(rng() * 2 - 1);
        out[i] = svf.band * p ** 2.6 * smooth((1 - p) * 40);
      }
      break;
    }
    case 'heartbeat':
      sum(out, [thud(sr, n, 78, 46, 0.03, 0.07), 1], [thud(sr, n, 66, 40, 0.03, 0.08), 0.65, Math.floor(0.17 * sr)], [noiseHit(sr, n, 0.02, [['low', 260, 0.7]], seed), 0.5]);
      break;
  }
  normalise(out, 1);
  const fade = Math.min(n, Math.floor(0.012 * sr));
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  const gain = vel ** 1.4;
  for (let i = 0; i < n; i++) out[i] *= gain;
  return out;
}
