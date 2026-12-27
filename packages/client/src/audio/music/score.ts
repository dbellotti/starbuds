import { makeRng } from '../dsp/core';
import type { DrumId } from '../dsp/drums';

export type InstrumentId =
  | 'banjo' | 'guitar' | 'mandolin' | 'upright' | 'fiddle' | 'theremin'
  | 'pad' | 'choir' | 'abass' | 'arp' | 'stab' | 'lead' | 'drums';

/** Times and durations in quarter notes from the start of the track. */
export interface Note {
  t: number;
  d: number;
  /** MIDI pitch. Ignored for drums. */
  p: number;
  /** 0..1 */
  v: number;
  /** Semitones to slide in from (negative = from below). */
  slide?: number;
  drum?: DrumId;
}

export interface Part {
  inst: InstrumentId;
  /** Index into Score.stems. */
  stem: number;
  /** dB */
  gain: number;
  /** -1..1 */
  pan: number;
  /** Reverb send, 0..1. */
  send: number;
  /** Tempo echo send, 0..1. */
  echo?: number;
  /** Bowed and lead parts: seconds-per-stroke tremolo rate, or bite. */
  tremolo?: number;
  bite?: number;
  /** Tone tweak for synth parts: filter multiplier. */
  open?: number;
  /** Marks parts that carry the tune, for tests. */
  tune?: boolean;
  notes: Note[];
}

/** One vertical layer. `from`..`to` is the intensity range over which it fades in; null = always on. */
export interface StemDef {
  name: string;
  fade: [number, number] | null;
}

export interface Score {
  id: string;
  bpm: number;
  /** Quarter notes per bar. 12/8 = 6. */
  barBeats: number;
  /** Quarter notes between strong beats, for groove and clash checks. */
  pulse: number;
  introBars: number;
  /** Bars after the intro, looped. 0 = play once. */
  loopBars: number;
  /** MIDI pitch class of the tonic, and scale steps for in-key pickups. */
  tonic: number;
  minor: boolean;
  /** 0.5 = straight eighths, 0.62 = relaxed swing. */
  swing: number;
  stems: StemDef[];
  /** Makeup into the master, dB. Set from measured loudness. */
  gain: number;
  reverb: { t60: number; damp: number; spring?: boolean };
  /** Musical chords for the clash checker and tests. */
  chords: ChordSpan[];
  parts: Part[];
}

export interface Chord {
  name: string;
  root: number;
  bass: number;
  /** Pitch classes. */
  tones: number[];
}
export interface ChordSpan {
  t: number;
  d: number;
  chord: Chord;
}

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClass = (name: string): number =>
  (LETTERS[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? 11 : 0)) % 12;

const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], '5': [0, 7], '6': [0, 4, 7, 9],
  add9: [0, 4, 7, 2]
};

export function parseChord(name: string): Chord {
  const match = /^([A-G][#b]?)([a-z0-9]*)(?:\/([A-G][#b]?))?$/.exec(name);
  const quality = match ? QUALITIES[match[2]] : undefined;
  if (!match || !quality) throw new Error(`Bad chord ${name}`);
  const root = pitchClass(match[1]);
  return { name, root, bass: match[3] ? pitchClass(match[3]) : root, tones: quality.map((i) => (root + i) % 12) };
}

/** `"Dm G/B Bb,C A"`: bars separated by spaces, equal splits by commas. */
export function progression(text: string, barBeats: number, startBar = 0): ChordSpan[] {
  const spans: ChordSpan[] = [];
  text.trim().split(/\s+/).forEach((bar, index) => {
    const names = bar.split(',');
    const d = barBeats / names.length;
    names.forEach((name, k) => spans.push({ t: (startBar + index) * barBeats + k * d, d, chord: parseChord(name) }));
  });
  return spans;
}

const LENGTHS: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 1 / 3 };

/**
 * Melody shorthand: `"D4q. A4e A4h | -q B4q"`. Letter = length (w h q e s, t = triplet eighth), dot adds half,
 * `-` rest, `!` accent, `?` soft, `/` slides in from below, `_` ties into the next note of the same pitch.
 * Each bar must add up exactly, which catches typos.
 */
export function melody(text: string, barBeats: number, startBar = 0, velocity = 0.7, transpose = 0): Note[] {
  const notes: Note[] = [];
  let tied: Note | null = null;
  text.split('|').forEach((bar, index) => {
    let at = 0;
    for (const token of bar.trim().split(/\s+/)) {
      const match = /^(-|[A-G][#b]?\d)([whqest])(\.?)([!?/_]*)$/.exec(token);
      if (!match) throw new Error(`Bad note "${token}" in bar ${index + 1}`);
      const d = LENGTHS[match[2]] * (match[3] ? 1.5 : 1);
      if (match[1] !== '-') {
        const name = match[1].slice(0, -1);
        const p = pitchClass(name) + 12 * (Number(match[1].slice(-1)) + 1) + transpose;
        const flags = match[4];
        const strong = at % (barBeats === 6 ? 1.5 : 2) === 0 ? 0.06 : 0;
        const v = Math.min(1, velocity + strong + (flags.includes('!') ? 0.15 : 0) - (flags.includes('?') ? 0.2 : 0));
        if (tied && tied.p === p) tied.d += d;
        else notes.push({ t: (startBar + index) * barBeats + at, d, p, v, ...(flags.includes('/') ? { slide: -2 } : {}) });
        tied = flags.includes('_') ? notes[notes.length - 1] : null;
      } else tied = null;
      at += d;
    }
    if (Math.abs(at - barBeats) > 1e-6) throw new Error(`Bar ${index + 1} is ${at} beats: "${bar.trim()}"`);
  });
  return notes;
}

export const shift = (notes: Note[], semitones: number, velocity = 1): Note[] =>
  notes.map((n) => ({ ...n, p: n.p + semitones, v: Math.min(1, n.v * velocity) }));

/** Repeats notes to a later bar. */
export const moveBars = (notes: Note[], bars: number, barBeats: number): Note[] =>
  notes.map((n) => ({ ...n, t: n.t + bars * barBeats }));

export function chordAt(chords: ChordSpan[], t: number): Chord {
  for (let i = chords.length - 1; i >= 0; i--) if (chords[i].t <= t + 1e-6) return chords[i].chord;
  return chords[0].chord;
}

/** Second voice that follows the tune in thirds and sixths and lands on chord tones when the tune does. */
export function harmonise(tune: Note[], chords: ChordSpan[], scale: number[], below = true, velocity = 0.8): Note[] {
  let previous = 0;
  return tune.map((n) => {
    const chord = chordAt(chords, n.t);
    const onChord = chord.tones.includes(n.p % 12);
    const pool = onChord ? chord.tones : scale;
    let best = n.p;
    let cost = Infinity;
    for (let gap = 3; gap <= 9; gap++) {
      const p = below ? n.p - gap : n.p + gap;
      if (gap === 6 || !pool.includes(((p % 12) + 12) % 12)) continue;
      const pc = p % 12;
      // Avoid-notes: a scale step that grinds against the chord underneath.
      const grinds = !chord.tones.includes(pc) && chord.tones.some((tone) => [1, 11].includes((pc - tone + 12) % 12));
      const c = Math.abs(gap - 4) + (previous ? Math.abs(p - previous) * 0.35 : 0) + (grinds ? 6 : 0);
      if (c < cost) {
        cost = c;
        best = p;
      }
    }
    previous = best;
    return { ...n, p: best, v: n.v * velocity };
  });
}

/** Small, reproducible imperfections: played, not programmed. */
export function humanise(notes: Note[], seed: number, timing: number, dynamics: number): Note[] {
  const rng = makeRng(seed);
  let push = 0;
  return notes.map((n) => {
    push = push * 0.7 + (rng() - 0.5) * 0.6;
    return {
      ...n,
      t: n.t + (push * 0.6 + (rng() - 0.5) * 0.4) * timing,
      v: Math.max(0.05, Math.min(1, n.v * (1 + (rng() - 0.5) * dynamics)))
    };
  });
}
