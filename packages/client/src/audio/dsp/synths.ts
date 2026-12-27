import { Svf, TAU, clamp, makeRng, midiToHz, pole, polyBlep, smooth } from './core';
import type { PhraseNote } from './strings';

export interface ThereminSpec {
  glide: number;
  vibrato: number;
  /** Adds odd harmonics: 0 pure whistle, 1 reedy. */
  reed: number;
}

/** One hand on pitch, one on volume. The glide is the instrument. */
export function theremin(sr: number, phrase: PhraseNote[], spec: ThereminSpec, seed: number): Float32Array {
  const rng = makeRng(seed);
  const last = phrase[phrase.length - 1];
  const n = Math.ceil((last.t + last.d + 0.7) * sr);
  const out = new Float32Array(n);
  let phase = 0;
  let index = 0;
  let from = phrase[0].midi - 1.5;
  let pitch = from;
  let env = 0;
  let env2 = 0;
  let vibPhase = rng();
  let breath = 0;
  let hz = midiToHz(pitch);
  const attack = pole(0.06, sr);
  const release = pole(0.16, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (index < phrase.length - 1 && t >= phrase[index + 1].t) {
      from = pitch;
      index++;
    }
    const note = phrase[index];
    const since = t - note.t;
    const on = t < note.t + note.d - 0.02;
    // Wide leaps take the hand longer.
    const time = Math.min(note.d * 0.5, spec.glide * (0.6 + Math.abs(note.midi - from) * 0.07));
    pitch = from + (note.midi - from) * smooth(since / Math.max(0.01, time));
    vibPhase += (5.7 + 0.5 * Math.sin(TAU * 0.31 * t)) / sr;
    const vib = (i & 7) === 0 ? spec.vibrato * smooth((since - time * 0.8) / 0.35) * Math.sin(TAU * vibPhase) : 0;
    const target = on ? (0.3 + 0.7 * note.vel) * (0.85 + 0.15 * Math.sin(Math.PI * clamp(since / note.d, 0, 1))) : 0;
    env += (target > env ? attack : release) * (target - env);
    env2 += attack * (env - env2);
    if ((i & 7) === 0) hz = midiToHz(pitch + vib);
    phase += hz / sr;
    if (phase >= 1) phase -= 1;
    const s = Math.sin(TAU * phase);
    breath += 0.12 * (rng() * 2 - 1 - breath);
    const shaped = s + spec.reed * (0.32 * Math.sin(TAU * 2 * phase + 0.4) + 0.2 * Math.sin(TAU * 3 * phase) + 0.07 * Math.sin(TAU * 4 * phase + 1));
    out[i] = (shaped * 0.62 + breath * 0.03) * env2;
  }
  return out;
}

export interface SynthSpec {
  wave: 'saw' | 'pulse' | 'tri';
  /** Voices per note, total spread in cents, and level of a sine under them. */
  voices: number;
  spread: number;
  sub: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  /** Filter: resting Hz, envelope amount in octaves, resonance, key tracking 0..1. */
  cutoff: number;
  envOct: number;
  q: number;
  track: number;
  filterDecay: number;
  drive: number;
  /** Slow filter motion in octaves. */
  drift: number;
}

export const PAD: SynthSpec = { wave: 'saw', voices: 3, spread: 16, sub: 0.2, attack: 0.55, decay: 1, sustain: 0.85, release: 0.9, cutoff: 700, envOct: 0.6, q: 0.7, track: 0.3, filterDecay: 1.5, drive: 0, drift: 0.35 };
export const CHOIR: SynthSpec = { wave: 'pulse', voices: 3, spread: 22, sub: 0, attack: 0.35, decay: 1, sustain: 0.9, release: 0.7, cutoff: 950, envOct: 0.3, q: 1.6, track: 0.4, filterDecay: 1, drive: 0, drift: 0.5 };
export const ANALOG_BASS: SynthSpec = { wave: 'saw', voices: 2, spread: 9, sub: 0.7, attack: 0.003, decay: 0.22, sustain: 0.55, release: 0.05, cutoff: 170, envOct: 2.6, q: 1.3, track: 0.4, filterDecay: 0.11, drive: 0.7, drift: 0 };
export const ARP: SynthSpec = { wave: 'pulse', voices: 2, spread: 8, sub: 0, attack: 0.002, decay: 0.14, sustain: 0.12, release: 0.09, cutoff: 700, envOct: 2.3, q: 2, track: 0.5, filterDecay: 0.09, drive: 0.2, drift: 0 };
export const STAB: SynthSpec = { wave: 'saw', voices: 3, spread: 18, sub: 0.3, attack: 0.004, decay: 0.3, sustain: 0.3, release: 0.12, cutoff: 520, envOct: 2.6, q: 1, track: 0.3, filterDecay: 0.16, drive: 0.5, drift: 0 };
export const SYNTH_LEAD: SynthSpec = { wave: 'pulse', voices: 2, spread: 11, sub: 0.25, attack: 0.012, decay: 0.3, sustain: 0.75, release: 0.12, cutoff: 1300, envOct: 1.2, q: 1.2, track: 0.6, filterDecay: 0.3, drive: 0.4, drift: 0 };

export function synth(sr: number, midi: number, seconds: number, vel: number, spec: SynthSpec, seed: number): Float32Array {
  const rng = makeRng(seed);
  const n = Math.ceil((seconds + spec.release * 3) * sr);
  const out = new Float32Array(n);
  const hz = midiToHz(midi);
  const voices = spec.voices;
  const inc = new Float64Array(voices);
  const phase = new Float64Array(voices);
  for (let v = 0; v < voices; v++) {
    const offset = voices === 1 ? 0 : (v / (voices - 1) - 0.5) * spec.spread;
    inc[v] = hz * 2 ** (offset / 1200) / sr;
    phase[v] = rng();
  }
  let subPhase = 0;
  const svf = new Svf(sr);
  const base = spec.cutoff * (hz / 220) ** spec.track;
  const attack = pole(spec.attack * 0.4, sr);
  const decay = pole(spec.decay * 0.5, sr);
  const release = pole(spec.release * 0.45, sr);
  let env = 0;
  let stage = 0;
  let filterEnv = 1;
  const filterDecay = Math.exp(-1 / (spec.filterDecay * sr));
  const driftPhase = rng() * TAU;
  const off = seconds * sr;
  const level = (0.3 + 0.7 * vel) / Math.sqrt(voices);
  for (let i = 0; i < n; i++) {
    if (i >= off) env += release * -env;
    else if (stage === 0) {
      env += attack * (1.05 - env);
      if (env >= 1) stage = 1;
    } else env += decay * (spec.sustain - env);
    let x = 0;
    for (let v = 0; v < voices; v++) {
      const step = inc[v];
      let p = phase[v] + step;
      if (p >= 1) p -= 1;
      phase[v] = p;
      if (spec.wave === 'saw') x += 2 * p - 1 - polyBlep(p, step);
      else if (spec.wave === 'pulse') {
        const q = p < 0.38 ? p + 0.62 : p - 0.38;
        x += (p < 0.38 ? 1.24 : -0.76) + polyBlep(p, step) - polyBlep(q, step);
      } else x += 4 * Math.abs(p - 0.5) - 1;
    }
    if (spec.sub > 0) {
      subPhase += hz / sr;
      x += spec.sub * 1.4 * Math.sin(TAU * subPhase);
    }
    filterEnv *= filterDecay;
    if ((i & 15) === 0) {
      const oct = spec.envOct * filterEnv * (0.5 + 0.5 * vel) + spec.drift * Math.sin(TAU * 0.17 * i / sr + driftPhase);
      svf.set(base * 2 ** oct, spec.q);
    }
    svf.tick(x);
    let y = svf.low;
    if (spec.drive > 0) y = Math.tanh(y * (1 + spec.drive * 2)) / (1 + spec.drive * 0.8);
    out[i] = y * env * level * 0.6;
  }
  const fade = Math.min(n, Math.floor(0.01 * sr));
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return out;
}
