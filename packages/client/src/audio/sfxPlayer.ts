import type { AudioLibrary } from './library';
import { SFX, type SfxName } from './sfx/catalog';

const MAX_VOICES = 26;
/** Decoded one-shots kept ready. The rest stay 16-bit until needed. */
const CACHE_BYTES = 3e6;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  priority: number;
  started: number;
  ends: number;
}

export interface PlayOptions {
  /** Linear, on top of the catalogue level. */
  gain?: number;
  /** -1..1 */
  pan?: number;
  /** Semitones. */
  pitch?: number;
  /** Context time; default now. */
  at?: number;
  priority?: number;
}

/** Fires pre-rendered one-shots with a hard cap on voices, so a massacre costs no more than a skirmish. */
export class SfxPlayer {
  /** Insertion order doubles as least-recently-used order. */
  private readonly buffers = new Map<Int16Array[], AudioBuffer>();
  cacheBytes = 0;
  private readonly voices: Voice[] = [];
  private readonly last = new Map<SfxName, number>();
  /** Semitones from A to the tonic of the current music, -6..5. */
  key = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly library: AudioLibrary, private readonly destination: AudioNode) {}

  get active(): number {
    const now = this.ctx.currentTime;
    return this.voices.filter((v) => v.ends > now).length;
  }

  play(name: SfxName, options: PlayOptions = {}, destination = this.destination): boolean {
    const { ctx } = this;
    const info = SFX[name];
    const now = ctx.currentTime;
    const at = Math.max(now, options.at ?? now);
    if (at - (this.last.get(name) ?? -9) < info.every) return false;
    const variants = this.library.sfx.get(name)?.filter(Boolean);
    if (!variants?.length) return false;
    const gainValue = options.gain ?? 1;
    if (gainValue < 0.02) return false;
    for (let i = this.voices.length - 1; i >= 0; i--) if (this.voices[i].ends < now) this.voices.splice(i, 1);
    const priority = options.priority ?? info.priority;
    if (this.voices.length >= MAX_VOICES && !this.steal(priority, now)) return false;
    this.last.set(name, at);

    const channels = variants[Math.floor(Math.random() * variants.length)];
    const buffer = this.decode(channels);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const semitones = (options.pitch ?? 0) + (info.tuned ? this.key : 0) + (Math.random() * 2 - 1) * info.wobble;
    const rate = 2 ** (semitones / 12);
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = gainValue * (info.wobble > 0 ? 0.88 + Math.random() * 0.24 : 1);
    source.connect(gain);
    const pan = options.pan ?? 0;
    if (Math.abs(pan) > 0.03) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner);
      panner.connect(destination);
      source.onended = () => { panner.disconnect(); gain.disconnect(); };
    } else {
      gain.connect(destination);
      source.onended = () => gain.disconnect();
    }
    source.start(at);
    this.voices.push({ source, gain, priority, started: at, ends: at + buffer.duration / rate });
    return true;
  }

  private decode(channels: Int16Array[]): AudioBuffer {
    const cached = this.buffers.get(channels);
    if (cached) {
      this.buffers.delete(channels);
      this.buffers.set(channels, cached);
      return cached;
    }
    const buffer = this.ctx.createBuffer(channels.length, channels[0].length, this.library.sampleRate);
    channels.forEach((from, c) => {
      const to = buffer.getChannelData(c);
      for (let i = 0; i < from.length; i++) to[i] = from[i] / 32767;
    });
    this.buffers.set(channels, buffer);
    this.cacheBytes += channels[0].length * channels.length * 4;
    for (const [key, old] of this.buffers) {
      if (this.cacheBytes <= CACHE_BYTES || old === buffer) break;
      this.buffers.delete(key);
      this.cacheBytes -= old.length * old.numberOfChannels * 4;
    }
    return buffer;
  }

  /** Frees the least important, oldest voice if it matters less than the newcomer. */
  private steal(priority: number, now: number): boolean {
    let victim = -1;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.priority > priority) continue;
      if (victim < 0 || v.priority < this.voices[victim].priority || (v.priority === this.voices[victim].priority && v.started < this.voices[victim].started)) victim = i;
    }
    if (victim < 0) return false;
    const [voice] = this.voices.splice(victim, 1);
    voice.gain.gain.setTargetAtTime(0, now, 0.008);
    voice.source.stop(now + 0.05);
    return true;
  }
}
