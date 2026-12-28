import type { ClassId, GameEvent } from '@starbuds/shared';

import type { AudioEngine, MusicScene, Settings, UiSound } from '../contracts';
import { isPhone } from '../phone';
import { EventMixer } from './events';
import { AudioLibrary } from './library';
import type { TrackId } from './music/tracks';
import { MusicPlayer, type Transition } from './musicPlayer';
import type { SfxName } from './sfx/catalog';
import { SfxPlayer } from './sfxPlayer';

/** Everything runs at 32 kHz: a third less memory and mixing than 48 kHz, with nothing audible lost above 15 kHz. */
const SAMPLE_RATE = 32000;
/** Sets a busy fight about 2 LU above full-intensity music. */
const MUSIC_TRIM = 0.8;
const SFX_TRIM = 1.55;
const BOSSES: TrackId[] = ['boss-howler', 'boss-harvester', 'boss-heart'];
const STAGES: TrackId[] = ['farm', 'wood', 'crater'];

function trackFor(scene: MusicScene, stage: number): TrackId | null {
  if (scene === 'none') return null;
  return scene === 'boss' ? BOSSES[stage] : scene;
}

/** What to keep rendered in each scene, most urgent first. Bounded so memory stays under budget. */
export function tracksToKeep(scene: MusicScene, stage: number, losing = false): TrackId[] {
  // Someone is down: have the lament ready, it is tiny.
  if (losing && scene !== 'defeat') return [...tracksToKeep(scene, stage), 'defeat'];
  switch (scene) {
    case 'none':
    case 'title': return ['title', 'lobby', 'farm'];
    case 'lobby': return ['lobby', 'farm'];
    case 'farm':
    case 'wood':
    case 'crater': return [scene, BOSSES[STAGES.indexOf(scene)]];
    case 'boss': return stage >= 2 ? [BOSSES[2], 'victory'] : [BOSSES[stage], STAGES[stage + 1]];
    case 'victory':
    case 'defeat': return [scene, 'lobby', 'farm'];
  }
}

export interface AudioDebug {
  readonly library: AudioLibrary;
  readonly music: MusicPlayer | null;
  readonly context: AudioContext | null;
  readonly output: AudioNode | null;
  readonly voices: number;
}

class Engine implements AudioEngine {
  private readonly library = new AudioLibrary(SAMPLE_RATE);
  private readonly mixer = new EventMixer();
  private readonly classes = new Map<number, ClassId>();
  private graph: Graph | null = null;
  private unlocking: Promise<void> | null = null;
  private scene: MusicScene = 'title';
  private stage = 0;
  private level = 0;
  private muffled = false;
  private health = 1;
  private nextBeat = 0;
  private losing = false;
  private volumes = { master: 0.8, music: 0.7, sfx: 0.8 };

  constructor() {
    this.library.want(tracksToKeep('title', 0), []);
  }

  get debug(): AudioDebug {
    return {
      library: this.library, music: this.graph?.music ?? null, context: this.graph?.ctx ?? null,
      output: this.graph?.output ?? null, voices: this.graph?.sfx.active ?? 0
    };
  }

  debugPlay(name: SfxName): void {
    this.graph?.sfx.play(name);
  }

  unlock(): Promise<void> {
    if (this.graph) return this.graph.ctx.state === 'running' ? Promise.resolve() : this.graph.ctx.resume();
    this.unlocking ??= this.open().finally(() => { this.unlocking = null; });
    return this.unlocking;
  }

  private async open(): Promise<void> {
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
    this.graph = new Graph(ctx, this.library, (t) => this.onTransition(t));
    this.graph.setVolumes(this.volumes);
    this.graph.setMuffled(this.muffled);
    this.graph.music.play(trackFor(this.scene, this.stage));
    // A timer, not the frame loop: music must survive a hidden tab or a long frame.
    setInterval(() => this.tick(), 90);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && ctx.state !== 'running') void ctx.resume();
      // On a computer, music may play on behind other tabs. A phone in a pocket should be quiet.
      else if (document.hidden && isPhone()) void ctx.suspend();
    });
    await ctx.resume();
    this.tick();
  }

  setScene(scene: MusicScene, stage = 0): void {
    const s = Math.max(0, Math.min(2, Math.floor(stage)));
    if (scene === this.scene && (scene !== 'boss' || s === this.stage)) return;
    this.scene = scene;
    this.stage = s;
    this.losing = false;
    const music = this.graph?.music;
    if (music) music.floor = scene === 'boss' ? 0.45 : 0;
    this.library.want(tracksToKeep(scene, s), [music?.playingId ?? null]);
    music?.play(trackFor(scene, s));
  }

  setIntensity(level: number): void {
    this.level = level;
    this.graph?.music.setIntensity(level);
  }

  setPlayers(players: ReadonlyArray<{ id: number; classId: ClassId }>): void {
    this.classes.clear();
    for (const player of players) this.classes.set(player.id, player.classId);
  }

  setHealth(fraction: number): void {
    this.health = fraction;
  }

  handleEvents(events: GameEvent[], localId: number, listener: { x: number; y: number }): void {
    const { graph } = this;
    if (!graph || !events.length || graph.ctx.state !== 'running') return;
    if (!this.losing && events.some((e) => e.type === 'downed' || e.type === 'died')) {
      this.losing = true;
      this.library.want(tracksToKeep(this.scene, this.stage, true), [graph.music.playingId]);
    }
    this.mixer.handle(events, {
      localId, x: listener.x, y: listener.y, now: graph.ctx.currentTime, minor: graph.music.current?.meta.minor ?? true,
      classOf: (id) => this.classes.get(id) ?? null,
      play: (name, options) => graph.sfx.play(name, options),
      duck: (depth, seconds) => graph.duck(depth, seconds),
      bossPhase: (phase) => { graph.music.floor = Math.min(1, 0.45 + phase * 0.4); }
    });
  }

  ui(sound: UiSound): void {
    const { graph } = this;
    if (graph?.ctx.state === 'running') graph.sfx.play(`ui-${sound}`, {}, graph.uiBus);
  }

  setMuffled(muffled: boolean): void {
    if (muffled === this.muffled) return;
    this.muffled = muffled;
    this.graph?.setMuffled(muffled);
  }

  applySettings(settings: Settings): void {
    this.volumes = { master: settings.master, music: settings.music, sfx: settings.sfx };
    this.graph?.setVolumes(this.volumes);
  }

  private tick(): void {
    const { graph } = this;
    if (!graph || graph.ctx.state !== 'running') return;
    graph.music.setIntensity(this.level);
    graph.music.tick();
    const now = graph.ctx.currentTime;
    if (this.health > 0 && this.health < 0.3 && !this.muffled && now >= this.nextBeat) {
      graph.sfx.play('heartbeat', { gain: 0.6 + (0.3 - this.health) * 1.6 });
      this.nextBeat = now + 0.62 + this.health * 1.3;
    }
  }

  private onTransition({ at, to }: Transition): void {
    const { graph } = this;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    const meta = graph.music.current?.meta;
    if (meta) {
      const fromA = ((meta.tonic - 9) % 12 + 12) % 12;
      graph.sfx.key = fromA > 6 ? fromA - 12 : fromA;
    }
    if (to && (STAGES.includes(to) || to === 'victory')) graph.riser(at, now);
    // The old track can go once its fade is over.
    setTimeout(() => this.library.want(tracksToKeep(this.scene, this.stage, this.losing), [graph.music.playingId]), (at - now) * 1000 + 1500);
  }
}

/** Nodes: layers -> music (muffle, duck, volume) + sfx (muffle, volume) -> limiter -> clip guard -> out. */
class Graph {
  readonly music: MusicPlayer;
  readonly sfx: SfxPlayer;
  readonly uiBus: GainNode;
  readonly output: AudioNode;
  private readonly duckGain: GainNode;
  private readonly musicGain: GainNode;
  private readonly sfxGain: GainNode;
  private readonly master: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly muffleGain: GainNode;
  private duckUntil = 0;
  private duckDepth = 0;

  constructor(readonly ctx: AudioContext, library: AudioLibrary, onTransition: (t: Transition) => void) {
    const gain = (to: AudioNode, value = 1): GainNode => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    const { input, output } = createLimiter(ctx);
    output.connect(ctx.destination);
    this.output = output;
    this.master = gain(input);
    this.uiBus = gain(this.master);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 15900;
    this.filter.Q.value = 0.3;
    this.filter.connect(this.master);
    this.muffleGain = gain(this.filter);
    this.sfxGain = gain(this.muffleGain);
    this.musicGain = gain(this.muffleGain);
    this.duckGain = gain(this.musicGain);
    this.sfx = new SfxPlayer(ctx, library, this.sfxGain);
    this.music = new MusicPlayer(ctx, library, this.duckGain, onTransition);
  }

  setVolumes(v: { master: number; music: number; sfx: number }): void {
    const now = this.ctx.currentTime;
    const taper = (x: number): number => Math.max(0, Math.min(1, x)) ** 1.15;
    this.master.gain.setTargetAtTime(taper(v.master), now, 0.03);
    this.musicGain.gain.setTargetAtTime(taper(v.music) * MUSIC_TRIM, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(taper(v.sfx) * SFX_TRIM, now, 0.03);
    this.uiBus.gain.setTargetAtTime(taper(v.sfx) * SFX_TRIM, now, 0.03);
  }

  setMuffled(muffled: boolean): void {
    const now = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(muffled ? 520 : 15900, now, muffled ? 0.09 : 0.16);
    this.muffleGain.gain.setTargetAtTime(muffled ? 0.62 : 1, now, 0.12);
  }

  /** Sidechain: music steps back for a moment. Deeper requests win over shallower ones in progress. */
  duck(depth: number, seconds: number): void {
    const now = this.ctx.currentTime;
    if (now < this.duckUntil && depth <= this.duckDepth) return;
    this.duckDepth = depth;
    this.duckUntil = now + seconds;
    const gain = this.duckGain.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - depth, now, 0.012);
    gain.setTargetAtTime(1, now + seconds * 0.6, 0.1 + seconds * 0.22);
  }

  /** Reverse-cymbal swell that lands on the downbeat of the next track. */
  riser(at: number, now: number): void {
    if (at - now > 0.4) this.sfx.play('riser', { at: now + 0.01, gain: 0.8, pitch: 12 * Math.log2(2 / Math.max(0.5, at - now)) });
  }
}

/** Brick wall for 40 simultaneous deaths. Unity gain below about -5 dBFS. */
export function createLimiter(ctx: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -5;
  comp.knee.value = 3;
  comp.ratio.value = 14;
  comp.attack.value = 0.002;
  comp.release.value = 0.16;
  // The node always adds make-up gain; take it back out.
  const trim = ctx.createGain();
  trim.gain.value = 0.76;
  const clip = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 1024 - 1;
    const a = Math.abs(x);
    // Straight to 0.7, then bends smoothly towards 0.89 (-1 dBFS).
    curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.19 * Math.tanh((a - 0.7) / 0.19));
  }
  clip.curve = curve;
  comp.connect(trim);
  trim.connect(clip);
  return { input: comp, output: clip };
}

/** The extras are for the jukebox in dev/ and for tests. */
export function createAudio(): AudioEngine & { readonly debug: AudioDebug; debugPlay(name: SfxName): void } {
  return new Engine();
}
