import type { StemChunk } from './music/codec';
import type { StemDef } from './music/score';
import type { TrackId } from './music/tracks';
import type { SfxName } from './sfx/catalog';

/** What playback needs to know about a track. The score itself stays in the worker. */
export interface TrackMeta {
  id: TrackId;
  bpm: number;
  barBeats: number;
  pulse: number;
  tonic: number;
  minor: boolean;
  stems: StemDef[];
  block: number;
  /** Frames: playback runs 0..intro+loop+overlap, then jumps back by `loop`. */
  intro: number;
  loop: number;
  total: number;
}

export type ToWorker =
  | { type: 'init'; sampleRate: number }
  /** Highest priority renders first. Repeating a request only changes its priority. */
  | { type: 'track'; id: TrackId; priority: number }
  | { type: 'drop'; id: TrackId };

export type FromWorker =
  | { type: 'meta'; meta: TrackMeta }
  | { type: 'chunk'; id: TrackId; index: number; stems: StemChunk[] }
  | { type: 'track-done'; id: TrackId; ms: number }
  | { type: 'sfx'; name: SfxName; variant: number; channels: Int16Array[] }
  | { type: 'sfx-done'; ms: number };
