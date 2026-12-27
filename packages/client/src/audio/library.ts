import { stemBytes, type StemChunk } from './music/codec';
import type { TrackId } from './music/tracks';
import type { FromWorker, ToWorker, TrackMeta } from './protocol';
import { SFX, type SfxName } from './sfx/catalog';

export interface Track {
  id: TrackId;
  meta: TrackMeta | null;
  chunks: StemChunk[][];
  done: boolean;
  renderMs: number;
  bytes: number;
}

/** Everything rendered so far. Asks the worker for what is wanted and forgets what is not. */
export class AudioLibrary {
  readonly tracks = new Map<TrackId, Track>();
  readonly sfx = new Map<SfxName, Int16Array[][]>();
  sfxMs = 0;
  sfxBytes = 0;
  private readonly worker: Worker;

  constructor(readonly sampleRate: number) {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'audio-render' });
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(event.data);
    this.post({ type: 'init', sampleRate });
  }

  /** Keeps exactly these tracks, rendering them in order of preference. `playing` is never dropped. */
  want(ids: TrackId[], playing: Array<TrackId | null>): void {
    for (const id of [...this.tracks.keys()]) {
      if (ids.includes(id) || playing.includes(id)) continue;
      this.tracks.delete(id);
      this.post({ type: 'drop', id });
    }
    ids.forEach((id, i) => {
      const priority = i === 0 ? 100 : 40 - i;
      const track = this.tracks.get(id);
      if (!track) this.tracks.set(id, { id, meta: null, chunks: [], done: false, renderMs: 0, bytes: 0 });
      if (!track?.done) this.post({ type: 'track', id, priority });
    });
  }

  get bytes(): number {
    let total = this.sfxBytes;
    for (const track of this.tracks.values()) total += track.bytes;
    return total;
  }

  dispose(): void {
    this.worker.terminate();
  }

  private post(message: ToWorker): void {
    this.worker.postMessage(message);
  }

  private receive(message: FromWorker): void {
    if (message.type === 'sfx') {
      const list = this.sfx.get(message.name) ?? [];
      list[message.variant] = message.channels;
      this.sfx.set(message.name, list);
      for (const channel of message.channels) this.sfxBytes += channel.byteLength;
      return;
    }
    if (message.type === 'sfx-done') {
      this.sfxMs = message.ms;
      return;
    }
    const track = this.tracks.get(message.type === 'meta' ? message.meta.id : message.id);
    if (!track) return;
    if (message.type === 'meta') {
      // A track dropped and requested again starts over.
      Object.assign(track, { meta: message.meta, chunks: [], done: false, bytes: 0 });
    } else if (message.type === 'chunk') {
      if (message.index !== track.chunks.length) return;
      track.chunks.push(message.stems);
      for (const stem of message.stems) track.bytes += stemBytes(stem);
    } else {
      track.done = true;
      track.renderMs = message.ms;
    }
  }

  get sfxReady(): boolean {
    return this.sfx.size === Object.keys(SFX).length;
  }
}
