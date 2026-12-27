import { Biquad, TAU, clamp, db, makeRng, midiToHz, mixInto, normalise, pole, polyBlep, smooth } from './core';

export interface PluckSpec {
  /** Seconds to -60 dB at A3; higher notes die sooner. */
  t60: number;
  /** Loop low-pass, 0 dull .. 1 bright. */
  sustainBright: number;
  /** Excitation cutoff in Hz at full velocity. */
  attackHz: number;
  /** Pluck point as a fraction of the string. */
  pick: number;
  /** 0 = clean displacement, 1 = noise burst. */
  grit: number;
  /** Strings go sharp when hit hard: cents at the attack. */
  bend: number;
  /** Seconds rendered at most. */
  length: number;
  /** Second string of the course, cents apart. 0 = single string. */
  course: number;
  /** Pick or finger knock: level, Hz. */
  knock: [number, number];
}

export const BANJO: PluckSpec = { t60: 1.15, sustainBright: 0.72, attackHz: 7200, pick: 0.11, grit: 0.35, bend: 9, length: 1.5, course: 0, knock: [0.22, 950] };
export const GUITAR: PluckSpec = { t60: 3.6, sustainBright: 0.6, attackHz: 4600, pick: 0.19, grit: 0.4, bend: 4, length: 2.6, course: 0, knock: [0.1, 320] };
export const MANDOLIN: PluckSpec = { t60: 1.5, sustainBright: 0.7, attackHz: 7600, pick: 0.15, grit: 0.4, bend: 5, length: 1.2, course: 7, knock: [0.13, 1400] };
export const UPRIGHT: PluckSpec = { t60: 2.1, sustainBright: 0.2, attackHz: 1500, pick: 0.3, grit: 0.25, bend: 12, length: 1.8, course: 0, knock: [0.3, 130] };

function string(sr: number, hz: number, vel: number, spec: PluckSpec, seed: number, slideFrom: number): Float32Array {
  const rng = makeRng(seed);
  const n = Math.floor(spec.length * sr);
  const out = new Float32Array(n);
  const period = sr / hz;

  // Loop filter: one-pole low-pass, gain-compensated at the fundamental so t60 is honoured.
  const a = clamp(0.25 + spec.sustainBright * 0.7, 0.05, 0.97);
  const w = TAU * hz / sr;
  const re = 1 - (1 - a) * Math.cos(w);
  const im = (1 - a) * Math.sin(w);
  const mag = a / Math.hypot(re, im);
  const filterDelay = Math.atan2(im, re) / w;
  const t60 = spec.t60 * (220 / hz) ** 0.45;
  const g = Math.min(0.9995, 10 ** (-3 / (t60 * hz)) / mag);

  // Excitation: one period of band-limited pluck shape plus noise, combed by the pluck position.
  const len = Math.max(8, Math.round(period));
  const raw = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const x = i / len;
    const shape = x < spec.pick ? x / spec.pick : (1 - x) / (1 - spec.pick);
    raw[i] = (shape - 0.5) * 1.6 * (1 - spec.grit) + (rng() * 2 - 1) * spec.grit;
  }
  const comb = Math.max(1, Math.round(len * spec.pick));
  const exc = new Float32Array(len);
  let mean = 0;
  for (let i = 0; i < len; i++) {
    exc[i] = raw[i] - 0.85 * raw[(i - comb + len) % len];
    mean += exc[i] / len;
  }
  const cutoff = spec.attackHz * (0.3 + 0.7 * vel) * (hz / 220) ** 0.15;
  const c = 1 - Math.exp(-TAU * Math.min(cutoff, sr * 0.45) / sr);
  let lp = 0;
  // Two passes around the period so the filtered shape is circular (no step at the wrap).
  for (let i = 0; i < len * 2; i++) {
    lp += c * (exc[i % len] - mean - lp);
    if (i >= len) raw[i - len] = lp;
  }

  const size = 4096;
  const mask = size - 1;
  const line = new Float32Array(size);
  let state = 0;
  const slideTime = 0.07 * sr;
  const bendTime = 0.045 * sr;
  for (let i = 0; i < n; i++) {
    const slide = slideFrom !== 0 && i < slideTime ? slideFrom * (1 - smooth(i / slideTime)) : 0;
    const cents = spec.bend * vel * Math.exp(-i / bendTime) + slide * 100;
    const delay = period / (cents === 0 ? 1 : 2 ** (cents / 1200)) - filterDelay;
    const read = i - delay;
    const k = Math.floor(read);
    const f = read - k;
    // Third-order Lagrange keeps the top end that linear interpolation would eat.
    const ym = line[(k - 1) & mask], y0 = line[k & mask], y1 = line[(k + 1) & mask], y2 = line[(k + 2) & mask];
    const fm = f - 1, fp = f + 1, f2 = f - 2;
    const y = -f * fm * f2 / 6 * ym + fp * fm * f2 / 2 * y0 - fp * f * f2 / 2 * y1 + fp * f * fm / 6 * y2;
    state += a * (y - state);
    const v = g * state + (i < len ? raw[i] : 0);
    line[i & mask] = v;
    out[i] = v;
  }
  return out;
}

export function pluck(sr: number, midi: number, vel: number, spec: PluckSpec, seed: number, slideFrom = 0): Float32Array {
  const hz = midiToHz(midi);
  let out: Float32Array;
  if (spec.course > 0) {
    out = string(sr, hz * 2 ** (-spec.course / 2400), vel, spec, seed, slideFrom);
    const second = string(sr, hz * 2 ** (spec.course / 2400), vel, spec, seed + 1, slideFrom);
    mixInto(out, second, 0.0035 * sr, 0.85);
  } else {
    out = string(sr, hz, vel, spec, seed, slideFrom);
  }
  normalise(out, 1);
  const rng = makeRng(seed + 77);
  const knock = new Biquad('band', spec.knock[1], 1.1, sr);
  const knockTime = 0.012 * sr;
  for (let i = 0; i < knockTime * 6; i++) {
    out[i] += knock.tick((rng() * 2 - 1) * Math.exp(-i / knockTime)) * spec.knock[0] * 4;
  }
  const fade = Math.floor(0.12 * sr);
  const gain = 0.25 + 0.75 * vel ** 1.3;
  for (let i = 0; i < out.length; i++) {
    out[i] *= gain * (i > out.length - fade ? (out.length - i) / fade : 1) * Math.min(1, i / 12);
  }
  return out;
}

export interface PhraseNote {
  /** Seconds from the start of the phrase. */
  t: number;
  d: number;
  midi: number;
  vel: number;
}

export interface BowSpec {
  /** Bow pressure: brighter and scratchier. */
  bite: number;
  vibrato: number;
  /** Seconds for the bow to speak. */
  attack: number;
  /** Rapid bow changes per second, 0 = off. */
  tremolo: number;
}

/** A bowed phrase. Playing it as one gesture gives real legato, slides and bow changes. */
export function bow(sr: number, phrase: PhraseNote[], spec: BowSpec, seed: number): Float32Array {
  const rng = makeRng(seed);
  const last = phrase[phrase.length - 1];
  const n = Math.ceil((last.t + last.d + 0.3) * sr);
  const out = new Float32Array(n);
  const noiseBand = new Biquad('band', 2600, 0.7, sr);
  const edge = new Biquad('high', 1400, 0.6, sr);
  let phaseA = rng();
  let phaseB = rng();
  let index = 0;
  let pitch = phrase[0].midi - 0.35;
  let env = 0;
  let tone = 0;
  let drift = 0;
  let driftTarget = 0;
  let vibPhase = 0;
  let hz = midiToHz(pitch);
  const attack = pole(spec.attack, sr);
  const release = pole(0.07, sr);
  const glide = pole(0.018, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    while (index < phrase.length - 1 && t >= phrase[index + 1].t) index++;
    const note = phrase[index];
    const since = t - note.t;
    const on = since < note.d - 0.012;
    pitch += glide * (note.midi - pitch);
    if ((i & 1023) === 0) driftTarget = (rng() - 0.5) * 0.09;
    drift += 0.0009 * (driftTarget - drift);
    vibPhase += (5.3 + drift * 9) / sr;
    if ((i & 7) === 0) hz = midiToHz(pitch + drift + spec.vibrato * smooth((since - 0.16) / 0.3) * Math.sin(TAU * vibPhase));
    // Each bow stroke swells a little into the note.
    const swell = 0.78 + 0.22 * Math.sin(Math.PI * clamp(since / Math.max(0.12, note.d), 0, 1));
    const trem = spec.tremolo > 0 ? 0.45 + 0.55 * Math.abs(Math.sin(Math.PI * spec.tremolo * t)) : 1;
    const target = on ? (0.35 + 0.65 * note.vel) * swell * trem : 0;
    env += (target > env ? attack : release) * (target - env);

    const incA = hz / sr;
    const incB = incA * 1.0035;
    phaseA += incA; if (phaseA >= 1) phaseA -= 1;
    phaseB += incB; if (phaseB >= 1) phaseB -= 1;
    const saw = 2 * phaseA - 1 - polyBlep(phaseA, incA) + 0.45 * (2 * phaseB - 1 - polyBlep(phaseB, incB));
    // Louder bowing opens the tone.
    const cut = 1 - Math.exp(-TAU * (900 + (2600 + 3600 * spec.bite) * env) / sr);
    tone += cut * (saw - tone);
    const hiss = noiseBand.tick(rng() * 2 - 1);
    const scratch = since < 0.05 ? 1 + 5 * (1 - since / 0.05) : 1;
    out[i] = (tone + edge.tick(tone) * 0.35 * spec.bite) * env * 0.55 + hiss * env * (0.02 + 0.035 * spec.bite) * scratch * (0.6 + 0.4 * saw);
  }
  return out;
}

/** Resonances applied to a whole instrument channel. */
export type EqBand = ['low' | 'high' | 'peak' | 'lowshelf' | 'highshelf', number, number, number];
export const BODY: Record<'banjo' | 'guitar' | 'mandolin' | 'upright' | 'fiddle', EqBand[]> = {
  banjo: [['high', 150, 0.7, 0], ['peak', 310, 1.6, 4], ['peak', 720, 1.8, 5], ['peak', 1500, 1.4, 3], ['peak', 3300, 1.2, 3], ['highshelf', 7500, 0.7, -5]],
  guitar: [['high', 75, 0.7, 0], ['peak', 108, 2.4, 4], ['peak', 205, 2.2, 3], ['peak', 420, 1.4, -2.5], ['peak', 2400, 1, 2.5], ['highshelf', 6500, 0.7, -3]],
  mandolin: [['high', 180, 0.7, 0], ['peak', 390, 2, 4], ['peak', 1150, 1.5, 3], ['peak', 3600, 1.2, 2], ['highshelf', 8000, 0.7, -4]],
  upright: [['high', 32, 0.7, 0], ['peak', 72, 1.2, 3], ['peak', 190, 1.4, 2], ['peak', 420, 1.2, -3], ['peak', 900, 1.2, 4], ['low', 3400, 0.6, 0]],
  fiddle: [['high', 185, 0.7, 0], ['peak', 285, 3.5, 6], ['peak', 470, 3, 5], ['peak', 760, 2, -5], ['peak', 1180, 2.2, 3], ['peak', 2500, 1.3, 6], ['highshelf', 5200, 0.7, -9]]
};

export const bodyGain = db(-3);
