import { encodeStem, type StemChunk } from './codec';
import { humanise, type InstrumentId, type Note, type Part, type Score } from './score';
import { Biquad, db, hash } from '../dsp/core';
import { drum, type DrumId } from '../dsp/drums';
import { Echo, Ensemble, LinkedMaster, Plate, Spring, tape } from '../dsp/effects';
import { BANJO, BODY, GUITAR, MANDOLIN, UPRIGHT, bow, pluck, type EqBand, type PhraseNote, type PluckSpec } from '../dsp/strings';
import { ANALOG_BASS, ARP, CHOIR, PAD, STAB, SYNTH_LEAD, synth, theremin, type SynthSpec } from '../dsp/synths';

/** Audio kept past the loop point so reverb and ringing strings have settled where playback jumps back. */
export const OVERLAP_SECONDS = 3;

/** About a second per chunk. */
export const BLOCK_FRAMES = 32768;

interface Voice {
  level: number;
  eq: EqBand[];
  /** Seconds to damp a note at its end; 0 = the clip shapes its own end. */
  damp: number;
  /** Timing looseness in seconds. */
  loose: number;
  ensemble?: { ms: number; rate: number; mix: number };
}

const VOICES: Record<InstrumentId, Voice> = {
  banjo: { level: -8, eq: BODY.banjo, damp: 0.05, loose: 0.006 },
  guitar: { level: -8, eq: BODY.guitar, damp: 0.09, loose: 0.007 },
  mandolin: { level: -10, eq: BODY.mandolin, damp: 0.03, loose: 0.007 },
  upright: { level: -5, eq: BODY.upright, damp: 0.07, loose: 0.006 },
  fiddle: { level: -15, eq: BODY.fiddle, damp: 0, loose: 0.009 },
  theremin: { level: -15.5, eq: [['high', 160, 0.7, 0], ['highshelf', 3500, 0.7, -3]], damp: 0, loose: 0.006 },
  pad: { level: -18, eq: [['high', 150, 0.7, 0], ['highshelf', 4000, 0.7, -3]], damp: 0, loose: 0, ensemble: { ms: 2.2, rate: 0.6, mix: 0.75 } },
  choir: { level: -28, eq: [['high', 220, 0.7, 0], ['peak', 620, 2.5, 7], ['peak', 1080, 3, 6], ['peak', 2600, 3, 3], ['highshelf', 3800, 0.7, -8]], damp: 0, loose: 0, ensemble: { ms: 3, rate: 0.8, mix: 0.8 } },
  abass: { level: -5.5, eq: [['high', 32, 0.7, 0], ['peak', 90, 1, 2]], damp: 0, loose: 0.001 },
  arp: { level: -9, eq: [['high', 260, 0.7, 0]], damp: 0, loose: 0.001, ensemble: { ms: 1.2, rate: 0.9, mix: 0.5 } },
  stab: { level: -9.5, eq: [['high', 140, 0.7, 0]], damp: 0, loose: 0.003, ensemble: { ms: 1.8, rate: 0.7, mix: 0.6 } },
  lead: { level: -13, eq: [['high', 200, 0.7, 0], ['highshelf', 6000, 0.7, -3]], damp: 0, loose: 0.003, ensemble: { ms: 1, rate: 0.9, mix: 0.35 } },
  drums: { level: -3, eq: [], damp: 0, loose: 0.004 }
};

const PLUCKS: Partial<Record<InstrumentId, PluckSpec>> = { banjo: BANJO, guitar: GUITAR, mandolin: MANDOLIN, upright: UPRIGHT };
const SYNTHS: Partial<Record<InstrumentId, SynthSpec>> = { pad: PAD, choir: CHOIR, abass: ANALOG_BASS, arp: ARP, stab: STAB, lead: SYNTH_LEAD };

/** Pan, level dB, reverb send, as heard from in front of the kit. */
const KIT: Record<DrumId, [number, number, number]> = {
  kick: [0, -1, 0.03], 'kick-heavy': [0, 0, 0.05], brush: [0.12, -8, 0.18], 'brush-sweep': [-0.25, -16, 0.15], snare: [0.08, -6, 0.2],
  'snare-heavy': [0.05, -5, 0.28], rim: [0.3, -13, 0.25], hat: [0.4, -23, 0.05], 'hat-open': [0.4, -23, 0.1], ride: [-0.45, -20, 0.12],
  crash: [-0.4, -15, 0.3], 'tom-low': [0.4, -5, 0.2], 'tom-mid': [0.1, -6, 0.2], 'tom-high': [-0.25, -7, 0.2], stomp: [-0.1, -3, 0.16],
  clap: [0.22, -11, 0.3], shaker: [-0.5, -21, 0.08], tambourine: [0.5, -20, 0.15], anvil: [-0.3, -13, 0.35], impact: [0, -4, 0.25],
  riser: [0, -13, 0.3], heartbeat: [0, -2, 0.05]
};

const MIX_EQ: EqBand[] = [['high', 28, 0.7, 0], ['lowshelf', 105, 0.7, -4], ['peak', 260, 0.8, -1.5], ['highshelf', 2200, 0.6, 4], ['highshelf', 6500, 0.7, 3.5]];

interface Event {
  start: number;
  /** Frames until damping begins, or Infinity. */
  hold: number;
  note: Note;
  phrase?: PhraseNote[];
  variant: number;
}
interface Playing {
  clip: Float32Array;
  at: number;
  start: number;
  hold: number;
  left: number;
  right: number;
}

const swing = (t: number, amount: number): number => {
  const beat = Math.floor(t + 1e-6);
  const f = Math.max(0, t - beat);
  return beat + (f < 0.5 ? f * amount / 0.5 : amount + (f - 0.5) * (1 - amount) / 0.5);
};

class Channel {
  readonly mono: Float32Array;
  readonly right: Float32Array;
  private readonly voice: Voice;
  private readonly filters: Biquad[];
  private readonly ensemble: Ensemble | null;
  private readonly events: Event[] = [];
  private readonly playing: Playing[] = [];
  private next = 0;
  private quiet = 0;
  private readonly dampK: number;

  constructor(readonly part: Part, private readonly score: Score, private readonly sr: number, frames: Frames, seed: number, block: number, private readonly cache: Map<string, Float32Array>) {
    this.voice = VOICES[part.inst];
    this.mono = new Float32Array(block);
    this.right = part.inst === 'drums' ? new Float32Array(block) : this.mono;
    this.filters = this.voice.eq.map(([type, hz, q, gain]) => new Biquad(type, hz, q, sr, gain));
    const e = this.voice.ensemble;
    this.ensemble = e ? new Ensemble(sr, e.ms, frames.loop || sr * 8, e.rate) : null;
    this.dampK = this.voice.damp ? Math.exp(-1 / (this.voice.damp * 0.4 * sr)) : 1;
    this.schedule(frames, seed);
  }

  private schedule(frames: Frames, seed: number): void {
    const { part, score, sr, voice } = this;
    const beat = 60 / score.bpm;
    const loopStart = score.introBars * score.barBeats;
    // Notes held across the loop point are re-struck there, so every pass of the loop starts the same way.
    const nominal = part.notes
      .flatMap((n) => (frames.loop && n.t < loopStart - 0.02 && n.t + n.d > loopStart + 0.02
        ? [{ ...n, d: loopStart - n.t }, { ...n, t: loopStart, d: n.t + n.d - loopStart }] : [n]))
      .sort((a, b) => a.t - b.t || a.p - b.p);
    const played = humanise(nominal, seed, voice.loose / beat * 2, 0.16);
    const push = (event: Event, t: number): void => {
      this.events.push(event);
      if (frames.loop && t >= loopStart - 1e-6 && event.start < frames.intro + frames.overlap) this.events.push({ ...event, start: event.start + frames.loop });
    };
    const time = (t: number): number => Math.max(0, swing(t, score.swing) * beat);
    if (part.inst === 'fiddle' || part.inst === 'theremin') {
      let i = 0;
      while (i < played.length) {
        let end = i;
        while (end + 1 < played.length && nominal[end + 1].t - (nominal[end].t + nominal[end].d) < 0.05 && nominal[end + 1].t !== loopStart) end++;
        const t0 = time(played[i].t);
        const phrase = played.slice(i, end + 1).map((n, k) => {
          const t = time(n.t) - t0;
          return { t: Math.max(0, t), d: k + i < end ? time(played[i + k + 1].t) - t0 - t : n.d * beat, midi: n.p, vel: n.v };
        });
        push({ start: Math.round(t0 * sr), hold: Infinity, note: played[i], phrase, variant: i }, nominal[i].t);
        i = end + 1;
      }
    } else {
      played.forEach((note, i) => push({
        start: Math.round(time(note.t) * sr),
        hold: voice.damp ? Math.max(0.04, note.d * beat) * sr : Infinity,
        note,
        variant: i % 3
      }, nominal[i].t));
    }
    this.events.sort((a, b) => a.start - b.start);
  }

  private clip(event: Event): { clip: Float32Array; gain: number } {
    const { part, sr, cache } = this;
    const { note, phrase } = event;
    if (phrase) {
      const seed = hash(part.inst) + event.variant * 13;
      return {
        clip: part.inst === 'fiddle'
          ? bow(sr, phrase, { bite: part.bite ?? 0.45, vibrato: 0.16, attack: 0.03, tremolo: part.tremolo ?? 0 }, seed)
          : theremin(sr, phrase, { glide: 0.13, vibrato: 0.32, reed: part.bite ?? 0.35 }, seed),
        gain: 1
      };
    }
    const level = Math.max(1, Math.round(note.v * 6));
    const vel = level / 6;
    const d = Math.round(note.d * 60 / this.score.bpm * 200) / 200;
    const pluckSpec = PLUCKS[part.inst];
    // Short notes only need as much string as will be heard before the hand damps it.
    const ring = Math.min(12, Math.ceil(d * 4 + 1));
    const key = `${part.inst}|${note.drum ?? note.p}|${level}|${pluckSpec ? `${event.variant}/${ring}` : note.drum ? event.variant : `${d}|${part.open ?? 1}`}|${note.slide ?? 0}`;
    let clip = cache.get(key);
    if (!clip) {
      const seed = hash(key);
      if (note.drum) clip = drum(sr, note.drum, vel, event.variant);
      else if (pluckSpec) clip = pluck(sr, note.p, vel, { ...pluckSpec, length: Math.min(pluckSpec.length, ring / 4 + 0.05) }, seed, note.slide ?? 0);
      else {
        const spec = SYNTHS[part.inst] as SynthSpec;
        clip = synth(sr, note.p, d, vel, part.open ? { ...spec, cutoff: spec.cutoff * part.open } : spec, seed);
      }
      cache.set(key, clip);
    }
    return { clip, gain: note.v / vel };
  }

  /** Adds this channel to its stem and reverb send. */
  render(frame: number, n: number, left: Float32Array, right: Float32Array, send: Float32Array, echo: Float32Array | null): void {
    const { events, playing, mono, right: monoR, part, dampK } = this;
    while (this.next < events.length && events[this.next].start < frame + n) {
      const event = events[this.next++];
      const { clip, gain } = this.clip(event);
      const kit = event.note.drum ? KIT[event.note.drum] : null;
      const g = gain * (kit ? db(kit[1]) : 1);
      const angle = ((kit ? kit[0] : 0) + 1) * Math.PI / 4;
      playing.push({
        clip, at: 0, start: event.start, hold: event.hold,
        left: kit ? g * Math.cos(angle) * Math.SQRT2 : g, right: kit ? g * Math.sin(angle) * Math.SQRT2 : g
      });
    }
    if (!playing.length && this.quiet > 1) return;
    mono.fill(0, 0, n);
    if (monoR !== mono) monoR.fill(0, 0, n);
    this.quiet = playing.length ? 0 : this.quiet + n / this.sr;
    for (let k = playing.length - 1; k >= 0; k--) {
      const p = playing[k];
      const offset = Math.max(0, p.start - frame);
      const count = Math.min(n - offset, p.clip.length - p.at);
      const free = Math.min(count, Math.max(0, Math.ceil(p.hold - p.at)));
      const { clip, at, left: gl, right: gr } = p;
      if (monoR !== mono) {
        for (let i = 0; i < count; i++) {
          mono[offset + i] += clip[at + i] * gl;
          monoR[offset + i] += clip[at + i] * gr;
        }
      } else {
        for (let i = 0; i < free; i++) mono[offset + i] += clip[at + i] * gl;
        let damping = gl;
        for (let i = free; i < count; i++) {
          damping *= dampK;
          mono[offset + i] += clip[at + i] * damping;
        }
        p.left = damping;
      }
      p.at += count;
      if (p.at >= clip.length || p.left < 1e-5) playing.splice(k, 1);
    }
    for (const filter of this.filters) filter.process(mono, n);
    const level = db(this.voice.level + part.gain);
    const angle = (Math.max(-0.92, Math.min(0.92, part.pan * 1.6)) + 1) * Math.PI / 4;
    const l = level * Math.cos(angle) * Math.SQRT2;
    const r = level * Math.sin(angle) * Math.SQRT2;
    const wet = part.send * level;
    const echoWet = (part.echo ?? 0) * level;
    if (this.ensemble) this.ensemble.process(mono, left, right, n, level, this.voice.ensemble?.mix ?? 0.5, frame);
    else for (let i = 0; i < n; i++) {
      left[i] += mono[i] * l;
      right[i] += monoR[i] * r;
    }
    for (let i = 0; i < n; i++) send[i] += (mono[i] + monoR[i]) * 0.5 * wet;
    if (echo && echoWet > 0) for (let i = 0; i < n; i++) echo[i] += mono[i] * echoWet;
  }
}

export interface Frames {
  intro: number;
  loop: number;
  overlap: number;
  total: number;
}

export function framesOf(score: Pick<Score, 'bpm' | 'barBeats' | 'introBars' | 'loopBars'>, sr: number): Frames {
  const bar = score.barBeats * 60 / score.bpm * sr;
  const intro = Math.round(score.introBars * bar);
  const loop = Math.round(score.loopBars * bar);
  const overlap = loop ? Math.min(loop, OVERLAP_SECONDS * sr) : 3 * sr;
  return { intro, loop, overlap, total: intro + loop + overlap };
}

/** Renders a score block by block, so playback can start long before the end is done. */
export class TrackRenderer {
  readonly frames: Frames;
  frame = 0;
  private readonly channels: Channel[];
  private readonly buses: Float32Array[];
  private readonly sends: Float32Array[];
  private readonly echoes: Array<{ bus: Float32Array; fx: Echo } | null>;
  private readonly plates: Plate[];
  private readonly springs: Array<Spring | null>;
  private readonly tilt: Biquad[][];
  private readonly master: LinkedMaster;

  constructor(readonly score: Score, readonly sr: number, readonly block = BLOCK_FRAMES, solo?: (part: Part, index: number) => boolean) {
    this.frames = framesOf(score, sr);
    const cache = new Map<string, Float32Array>();
    this.channels = score.parts
      .map((part, i) => ({ part, i }))
      .filter(({ part, i }) => !solo || solo(part, i))
      .map(({ part, i }) => new Channel(part, score, sr, this.frames, hash(score.id) + i * 977, block, cache));
    const stems = score.stems.length;
    this.buses = Array.from({ length: stems * 2 }, () => new Float32Array(block));
    this.sends = score.stems.map(() => new Float32Array(block));
    const dotted = Math.round((score.pulse === 1.5 ? 1 : 0.75) * 60 / score.bpm * sr);
    this.echoes = score.stems.map((_, s) => (score.parts.some((p) => p.stem === s && p.echo) ? { bus: new Float32Array(block), fx: new Echo(dotted, 0.42) } : null));
    this.plates = score.stems.map(() => new Plate(sr, score.reverb.t60, score.reverb.damp));
    this.springs = score.stems.map(() => (score.reverb.spring ? new Spring(sr) : null));
    // Same tonal balance on every stem: leaner lows, open top.
    this.tilt = this.buses.map(() => MIX_EQ.map(([type, hz, q, gain]) => new Biquad(type, hz, q, sr, gain)));
    this.master = new LinkedMaster(sr, stems, db(score.gain));
  }

  get done(): boolean {
    return this.frame >= this.frames.total;
  }

  /** Float stems for the next block: [stem0 L, stem0 R, stem1 L, ...]. Buffers are reused. */
  renderFloat(): { channels: Float32Array[]; n: number } {
    const n = Math.min(this.block, this.frames.total - this.frame);
    const { buses, sends } = this;
    for (const bus of buses) bus.fill(0);
    for (const send of sends) send.fill(0);
    for (const echo of this.echoes) echo?.bus.fill(0);
    for (const channel of this.channels) {
      const s = channel.part.stem;
      channel.render(this.frame, n, buses[s * 2], buses[s * 2 + 1], sends[s], this.echoes[s]?.bus ?? null);
    }
    for (let s = 0; s < sends.length; s++) {
      const left = buses[s * 2];
      const right = buses[s * 2 + 1];
      this.echoes[s]?.fx.process(this.echoes[s]!.bus, left, right, n, 0.7);
      this.springs[s]?.process(sends[s], n);
      this.plates[s].process(sends[s], left, right, n, 1);
      for (const filter of this.tilt[s * 2]) filter.process(left, n);
      for (const filter of this.tilt[s * 2 + 1]) filter.process(right, n);
      tape(left, n, 0.35);
      tape(right, n, 0.35);
    }
    this.master.process(buses, n);
    this.frame += n;
    return { channels: buses, n };
  }

  renderChunk(): StemChunk[] {
    const { channels, n } = this.renderFloat();
    return this.score.stems.map((_, s) => encodeStem(channels[s * 2], channels[s * 2 + 1], n));
  }
}
