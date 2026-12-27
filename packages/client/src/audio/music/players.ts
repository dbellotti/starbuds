import { chordAt, type Chord, type ChordSpan, type Note } from './score';
import { makeRng } from '../dsp/core';
import type { DrumId } from '../dsp/drums';

/** Session musicians: each takes the chord chart and plays idiomatic parts from it. */

const inRange = (pc: number, lo: number, hi: number): number[] => {
  const list: number[] = [];
  for (let p = lo + ((pc - lo) % 12 + 12) % 12; p <= hi; p += 12) list.push(p);
  return list;
};
const nearestIn = (pc: number, to: number, lo: number, hi: number): number =>
  inRange(pc, lo, hi).reduce((best, p) => (Math.abs(p - to) < Math.abs(best - to) ? p : best), 999);

/** Chooses `size` chord tones between lo and hi, moving each voice as little as possible. */
export function voice(chord: Chord, previous: number[] | null, lo: number, hi: number, size: number): number[] {
  const pool = chord.tones.flatMap((pc) => inRange(pc, lo, hi)).sort((a, b) => a - b);
  let best: number[] = pool.slice(0, size);
  let bestCost = Infinity;
  const centre = (lo + hi) / 2;
  const third = chord.tones[1];
  const pick = (from: number, chosen: number[]): void => {
    if (chosen.length === size) {
      const pcs = new Set(chosen.map((p) => p % 12));
      let cost = pcs.has(third) ? 0 : 6;
      cost += (Math.min(size, chord.tones.length) - pcs.size) * 4;
      for (let i = 1; i < size; i++) {
        const gap = chosen[i] - chosen[i - 1];
        if (gap < 3) cost += chosen[i] < 60 ? 6 : 2;
        if (gap > 9) cost += 3;
      }
      if (previous) for (let i = 0; i < size; i++) cost += Math.abs(chosen[i] - previous[i]);
      cost += Math.abs(chosen.reduce((a, b) => a + b, 0) / size - centre) * (previous ? 0.25 : 1);
      if (cost < bestCost) {
        bestCost = cost;
        best = chosen.slice();
      }
      return;
    }
    for (let i = from; i < pool.length; i++) {
      chosen.push(pool[i]);
      pick(i + 1, chosen);
      chosen.pop();
    }
  };
  pick(0, []);
  return best;
}

/** Sustained, voice-led chords. Common tones are held rather than re-struck. */
export function pads(chords: ChordSpan[], lo: number, hi: number, size: number, velocity: number, maxHold = 16): Note[] {
  const notes: Note[] = [];
  let previous: number[] | null = null;
  let live: Note[] = [];
  for (const span of chords) {
    const pitches = voice(span.chord, previous, lo, hi, size);
    const next: Note[] = [];
    for (const p of pitches) {
      const held = live.find((n) => n.p === p && Math.abs(n.t + n.d - span.t) < 1e-6 && n.d + span.d <= maxHold);
      if (held) {
        held.d += span.d;
        next.push(held);
      } else {
        const note = { t: span.t, d: span.d, p, v: velocity };
        notes.push(note);
        next.push(note);
      }
    }
    live = next;
    previous = pitches;
  }
  return notes;
}

/** Bass note on the strong beats, brushed chord on the weak ones. */
export function boomChuck(chords: ChordSpan[], from: number, to: number, barBeats: number, velocity: number, seed: number): Note[] {
  const rng = makeRng(seed);
  const notes: Note[] = [];
  let previous: number[] | null = null;
  let chordName = '';
  let shape: number[] = [];
  const strum = (t: number, v: number, d: number, up: boolean): void => {
    const list = up ? shape.slice(1).reverse() : shape;
    list.forEach((p, i) => notes.push({ t: t + i * 0.022, d, p, v: v * (up ? 0.8 : 0.9 + i * 0.03) }));
  };
  const jig = barBeats === 6;
  for (let t = from; t < to - 1e-6; t += jig ? 3 : 2) {
    const chord = chordAt(chords, t);
    if (chord.name !== chordName) {
      shape = voice(chord, previous, 50, 67, 4);
      previous = shape;
      chordName = chord.name;
    }
    const second = Math.round((t - from) / (jig ? 3 : 2)) % 2 === 1;
    const fifth = chord.tones.length > 2 ? chord.tones[2] : chord.tones[1];
    const bassPc = second && chord.bass === chord.root ? fifth : chord.bass;
    notes.push({ t, d: 1.1, p: nearestIn(bassPc, 45, 40, 52), v: velocity * (second ? 0.88 : 1) });
    if (jig) {
      strum(t + 1, velocity * 0.45, 0.3, true);
      strum(t + 1.5, velocity * 0.72, 0.6, false);
      strum(t + 2.5, velocity * 0.45, 0.3, true);
    } else {
      strum(t + 1, velocity * 0.74, 0.55, false);
      if (rng() < 0.6) strum(t + 1.5, velocity * 0.42, 0.4, true);
    }
  }
  return notes;
}

const ROLLS: Record<string, number[]> = {
  // 1 = high string .. 3 = low, 5 = the short drone string, 0 = rest.
  forward: [3, 2, 1, 5, 2, 1, 5, 1],
  alternating: [3, 2, 5, 1, 3, 2, 5, 1],
  backward: [1, 2, 5, 1, 2, 5, 1, 2],
  foggy: [2, 1, 5, 2, 1, 5, 2, 1],
  sparse: [3, 0, 1, 5, 0, 2, 1, 0],
  jig: [3, 2, 1, 5, 2, 1, 3, 2, 1, 5, 2, 1]
};

/** Scruggs-style picking over a voice-led left hand. `drone` is the pitch class of the short fifth string. */
export function roll(
  chords: ChordSpan[], from: number, to: number, step: number, patterns: string[], velocity: number, drone: number, lo = 55, hi = 72
): Note[] {
  const notes: Note[] = [];
  let shape: number[] | null = null;
  let name = '';
  const first = ROLLS[patterns[0]].length;
  const count = Math.round((to - from) / step);
  for (let i = 0; i < count; i++) {
    const t = from + i * step;
    const chord = chordAt(chords, t);
    if (chord.name !== name) {
      shape = voice(chord, shape, lo, hi, 3);
      name = chord.name;
    }
    const pattern = ROLLS[patterns[Math.floor(i / first) % patterns.length]];
    const finger = pattern[i % pattern.length];
    if (!finger || !shape) continue;
    const semitoneClash = chord.tones.some((pc) => [1, 11].includes(((pc - drone) % 12 + 12) % 12));
    const droneSafe = chord.tones.includes(drone) || !semitoneClash;
    const p = finger === 5 ? nearestIn(droneSafe ? drone : chord.tones[0], 68, 64, 76) : shape[3 - finger];
    const accent = i % first === 0 ? 1.12 : finger === 5 ? 0.72 : finger === 1 ? 0.95 : 0.86;
    // Fretting the next chord stops the strings of this one.
    let ring = 1;
    while (ring < 3 && chordAt(chords, t + ring * step).name === chord.name) ring++;
    notes.push({ t, d: step * ring, p, v: Math.min(1, velocity * accent) });
  }
  return notes;
}

export type BassStyle = 'two' | 'walk' | 'drive' | 'jig' | 'pedal' | 'octave';

export function bass(
  chords: ChordSpan[], from: number, to: number, barBeats: number, style: BassStyle, velocity: number, lo = 32, hi = 45, scale: number[] = []
): Note[] {
  const notes: Note[] = [];
  let last = (lo + hi) / 2 - 2;
  const root = (t: number): number => {
    const chord = chordAt(chords, t);
    return nearestIn(chord.bass, last, lo, hi);
  };
  const push = (t: number, d: number, p: number, v: number): void => {
    notes.push({ t, d, p, v: velocity * v });
    last = p;
  };
  for (let bar = from; bar < to - 1e-6; bar += barBeats) {
    const index = Math.round((bar - from) / barBeats);
    const chord = chordAt(chords, bar);
    const half = bar + barBeats / 2;
    const r = root(bar);
    const other = chordAt(chords, half);
    const fifth = nearestIn(chord.tones[Math.min(2, chord.tones.length - 1)], r, lo, hi);
    const next = bar + barBeats < to ? chordAt(chords, bar + barBeats) : chordAt(chords, from);
    if (style === 'two') {
      push(bar, 1.8, r, 1);
      const approach = index % 4 === 3;
      if (other !== chord) push(half, 1.7, root(half), 0.9);
      else push(half, approach ? 0.95 : 1.7, fifth, 0.86);
      if (approach) push(bar + 3, 0.95, approachTone(last, nearestIn(next.bass, last, lo, hi), scale), 0.8);
    } else if (style === 'walk') {
      const target = nearestIn(next.bass, r, lo, hi);
      const line = [r, nearestIn(chord.tones[1], r, lo, hi), fifth, approachTone(fifth, target, scale)];
      if (other !== chord) {
        line[1] = fifth;
        line[2] = root(half);
      }
      line.forEach((p, i) => push(bar + i, 0.92, p, i % 2 ? 0.82 : 1));
    } else if (style === 'jig') {
      push(bar, 1.4, r, 1);
      push(bar + 2.5, 0.45, r, 0.6);
      push(bar + 3, 1.4, other !== chord ? root(half) : fifth, 0.88);
      if (index % 4 === 3) push(bar + 5.5, 0.45, approachTone(last, nearestIn(next.bass, last, lo, hi), scale), 0.7);
    } else if (style === 'pedal') {
      if (other === chord) push(bar, barBeats * 0.96, r, 0.9);
      else {
        push(bar, barBeats * 0.48, r, 0.9);
        push(half, barBeats * 0.48, root(half), 0.85);
      }
    } else {
      const count = barBeats * 2;
      for (let i = 0; i < count; i++) {
        const base = i < count / 2 ? r : root(half);
        const up = style === 'octave' ? i % 2 === 1 : i % 8 === 3 || i % 8 === 6;
        push(bar + i * 0.5, 0.42, up ? base + 12 : base, i % 4 === 0 ? 1 : up ? 0.75 : 0.82);
        last = base;
      }
    }
  }
  return notes;
}

/** A scale step (or semitone when no scale fits) next to the coming root. */
function approachTone(from: number, target: number, scale: number[]): number {
  const down = from >= target;
  for (const step of down ? [2, 1] : [-2, -1]) {
    if (!scale.length || scale.includes(((target + step) % 12 + 12) % 12)) return target + step;
  }
  return target;
}

/**
 * Slow wail of guide tones: glides to a new chord tone at each change, arches up then down, and breathes at
 * the end of every phrase so it never turns into a whine.
 */
export function guideLine(chords: ChordSpan[], start: number, lo: number, hi: number, velocity: number, phrase = 8): Note[] {
  const notes: Note[] = [];
  let at = start;
  const origin = chords[0]?.t ?? 0;
  for (const span of chords) {
    const place = (span.t - origin) % (phrase * 2);
    const rising = place < phrase;
    const ends = (span.t - origin + span.d) % phrase < 1e-6;
    const options = span.chord.tones.flatMap((pc) => inRange(pc, lo, hi));
    const cost = (p: number): number => {
      const move = p - at;
      return Math.abs(Math.abs(move) - 2) + (move === 0 ? 3 : 0) + (move > 0 === rising ? 0 : 1.5);
    };
    const p = options.reduce((best, q) => (cost(q) < cost(best) ? q : best), options[0]);
    notes.push({ t: span.t, d: ends ? span.d * 0.6 : span.d, p, v: velocity * (rising ? 1 : 0.88) });
    at = p;
  }
  return notes;
}

/** `order` indexes a voice-led stack; -1 rests. */
export function arpeggio(
  chords: ChordSpan[], from: number, to: number, step: number, order: number[], velocity: number, lo: number, hi: number, size = 4, gate = 0.8
): Note[] {
  const notes: Note[] = [];
  let shape: number[] | null = null;
  let name = '';
  const count = Math.round((to - from) / step);
  for (let i = 0; i < count; i++) {
    const t = from + i * step;
    const chord = chordAt(chords, t);
    if (chord.name !== name) {
      shape = voice(chord, shape, lo, hi, size);
      name = chord.name;
    }
    const k = order[i % order.length];
    if (k < 0 || !shape) continue;
    const p = shape[k % size] + 12 * Math.floor(k / size);
    notes.push({ t, d: step * gate, p, v: velocity * (i % order.length === 0 ? 1.12 : i % 2 ? 0.8 : 0.95) });
  }
  return notes;
}

/** Off-beat chop or stab chords at given beats of the bar. */
export function chops(
  chords: ChordSpan[], from: number, to: number, barBeats: number, beats: number[], d: number, velocity: number, lo = 60, hi = 76, size = 3
): Note[] {
  const notes: Note[] = [];
  let shape: number[] | null = null;
  let name = '';
  for (let bar = from; bar < to - 1e-6; bar += barBeats) {
    beats.forEach((beat, k) => {
      const chord = chordAt(chords, bar + beat);
      if (chord.name !== name) {
        shape = voice(chord, shape, lo, hi, size);
        name = chord.name;
      }
      shape?.forEach((p, i) => notes.push({ t: bar + beat + i * 0.014, d, p, v: velocity * (k % 2 ? 1 : 0.92) }));
    });
  }
  return notes;
}

const LEVEL: Record<string, number> = { X: 1, x: 0.72, o: 0.4, '.': 0 };

/** Drum tab. Each string covers one or more bars at `step` beats per character and repeats. */
export function tab(lines: Partial<Record<DrumId, string>>, from: number, to: number, step: number, velocity = 1): Note[] {
  const notes: Note[] = [];
  for (const [drum, raw] of Object.entries(lines) as Array<[DrumId, string]>) {
    const pattern = raw.replace(/[\s|]/g, '');
    const count = Math.round((to - from) / step);
    for (let i = 0; i < count; i++) {
      const level = LEVEL[pattern[i % pattern.length]];
      if (level === undefined) throw new Error(`Bad drum tab "${raw}"`);
      if (level > 0) notes.push({ t: from + i * step, d: step, p: 0, v: level * velocity, drum });
    }
  }
  return notes;
}

/** Removes notes in a window, to make room for a fill or a breath. */
export const cut = (notes: Note[], from: number, to: number): Note[] => notes.filter((n) => n.t < from - 1e-6 || n.t >= to - 1e-6);

/** Scales velocity linearly across a window. */
export function swell(notes: Note[], from: number, to: number, a: number, b: number): Note[] {
  return notes.map((n) => (n.t >= from && n.t < to ? { ...n, v: Math.min(1, n.v * (a + (b - a) * (n.t - from) / (to - from))) } : n));
}
