import type { AudioLibrary, Track } from './library';
import { decodeStem } from './music/codec';
import type { TrackId } from './music/tracks';
import type { TrackMeta } from './protocol';

const LOOKAHEAD = 2.6;
const MIN_CHUNKS = 2;

/** One playing track: schedules decoded chunks back to back on the sample grid and mixes its layers. */
class Deck {
  readonly meta: TrackMeta;
  readonly out: GainNode;
  readonly gains: GainNode[];
  private readonly levels: number[];
  private readonly live = new Set<AudioBufferSourceNode>();
  /** Next frame of the linear render to schedule, and when it sounds. */
  private frame = 0;
  private played = 0;
  startTime: number;
  finished = false;

  constructor(private readonly ctx: BaseAudioContext, readonly track: Track, destination: AudioNode, at: number, level: number) {
    this.meta = track.meta as TrackMeta;
    this.startTime = Math.ceil(at * ctx.sampleRate) / ctx.sampleRate;
    this.out = ctx.createGain();
    this.out.connect(destination);
    this.levels = this.meta.stems.map((stem) => layerGain(stem.fade, level));
    this.gains = this.meta.stems.map((_, i) => {
      const gain = ctx.createGain();
      gain.gain.value = this.levels[i];
      gain.connect(this.out);
      return gain;
    });
  }

  schedule(until: number): void {
    const { ctx, meta, track } = this;
    const rate = ctx.sampleRate;
    while (!this.finished) {
      const when = this.startTime + this.played / rate;
      if (when > until) return;
      if (this.frame >= meta.total) {
        if (!meta.loop) {
          this.finished = true;
          return;
        }
        this.frame -= meta.loop;
      }
      const index = Math.floor(this.frame / meta.block);
      const chunk = track.chunks[index];
      if (!chunk) {
        // Rendering fell behind: slide the timeline instead of stacking late chunks.
        if (when < ctx.currentTime + 0.08) this.startTime += ctx.currentTime + 0.15 - when;
        return;
      }
      const from = this.frame - index * meta.block;
      const n = Math.min(meta.block - from, meta.total - this.frame);
      chunk.forEach((stem, i) => {
        const buffer = ctx.createBuffer(2, n, rate);
        decodeStem(stem, from, n, buffer.getChannelData(0), buffer.getChannelData(1));
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.gains[i]);
        source.onended = () => {
          source.disconnect();
          this.live.delete(source);
        };
        source.start(when);
        this.live.add(source);
      });
      this.frame += n;
      this.played += n;
    }
  }

  setLevel(level: number): void {
    this.meta.stems.forEach((stem, i) => {
      const value = layerGain(stem.fade, level);
      if (Math.abs(value - this.levels[i]) < 0.015 && !(value === 0 && this.levels[i] !== 0)) return;
      this.levels[i] = value;
      this.gains[i].gain.setTargetAtTime(value, this.ctx.currentTime, 0.12);
    });
  }

  /** Next musical boundary at least `after` seconds away. */
  boundary(after: number, beats: number): number {
    const length = beats * 60 / this.meta.bpm;
    const t = this.ctx.currentTime + after - this.startTime;
    return this.startTime + Math.max(0, Math.ceil(t / length - 1e-6)) * length;
  }

  stop(at: number): void {
    this.finished = true;
    for (const source of this.live) source.stop(at);
    setTimeout(() => this.out.disconnect(), Math.max(0, at - this.ctx.currentTime) * 1000 + 200);
  }
}

/** Equal-power-ish fade over the layer's intensity window. */
export function layerGain(fade: [number, number] | null, level: number): number {
  if (!fade) return 1;
  const t = Math.min(1, Math.max(0, (level - fade[0]) / (fade[1] - fade[0])));
  return Math.sin(t * Math.PI / 2);
}

export interface Transition {
  /** Seconds. */
  at: number;
  to: TrackId | null;
}

export class MusicPlayer {
  current: Deck | null = null;
  private target: TrackId | null = null;
  private waiting = false;
  private level = 0;
  private wanted = 0;
  private lastTime = 0;
  /** Layers never thin out below this. Boss phases raise it. */
  floor = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly library: AudioLibrary,
    private readonly destination: AudioNode,
    private readonly onTransition: (t: Transition) => void
  ) {}

  get playingId(): TrackId | null {
    return this.current?.track.id ?? null;
  }
  get intensity(): number {
    return this.level;
  }

  play(id: TrackId | null): void {
    if (id === this.target) return;
    this.target = id;
    this.waiting = this.playingId !== id;
  }

  setIntensity(level: number): void {
    this.wanted = Math.min(1, Math.max(0, level));
  }

  /** Call often; cheap when there is nothing to do. */
  tick(): void {
    const { ctx } = this;
    const now = ctx.currentTime;
    const dt = Math.min(0.5, Math.max(0, now - this.lastTime));
    this.lastTime = now;
    const goal = Math.max(this.floor, this.wanted);
    // Fights swell in under a second and ebb over several.
    this.level += (goal - this.level) * (1 - Math.exp(-dt / (goal > this.level ? 0.7 : 3.5)));
    if (Math.abs(goal - this.level) < 0.004) this.level = goal;
    this.current?.setLevel(this.level);
    if (this.waiting) this.tryTransition(now);
    this.current?.schedule(now + LOOKAHEAD);
  }

  private tryTransition(now: number): void {
    const { target, current, library } = this;
    if (target === null) {
      this.waiting = false;
      if (current) {
        current.out.gain.setTargetAtTime(0, now, 0.4);
        current.stop(now + 2);
        this.current = null;
      }
      return;
    }
    const track = library.tracks.get(target);
    if (!track?.meta || (track.chunks.length < MIN_CHUNKS && !track.done)) return;
    this.waiting = false;
    const urgent = target.startsWith('boss') || target === 'defeat';
    let at = now + 0.06;
    if (current && !current.finished) {
      const { barBeats, pulse, bpm } = current.meta;
      const bar = barBeats * 60 / bpm;
      at = current.boundary(urgent ? 0.1 : 0.25, urgent ? pulse : bar > 2.1 ? barBeats / 2 : barBeats);
      const lead = Math.min(at - now, urgent ? 0.25 : 0.9);
      const gain = current.out.gain;
      gain.setValueAtTime(1, Math.max(now, at - lead));
      gain.linearRampToValueAtTime(urgent ? 0.5 : 0.35, at);
      gain.linearRampToValueAtTime(0, at + (urgent ? 0.12 : 0.7));
      current.schedule(at + 0.8);
      current.stop(at + 0.85);
    }
    const urgentLevel = target.startsWith('boss') ? Math.max(this.level, this.floor) : this.level;
    this.current = new Deck(this.ctx, track, this.destination, at, urgentLevel);
    this.onTransition({ at, to: target });
  }
}
