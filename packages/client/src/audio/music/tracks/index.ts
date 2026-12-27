import type { Score } from '../score';
import { boss } from './boss';
import { crater } from './crater';
import { defeat, victory } from './endings';
import { farm } from './farm';
import { lobby } from './lobby';
import { title } from './title';
import { wood } from './wood';

export type TrackId = 'title' | 'lobby' | 'farm' | 'wood' | 'crater' | 'boss-howler' | 'boss-harvester' | 'boss-heart' | 'victory' | 'defeat';

/** Makeup per track in dB, checked by `tests/audio-music.test.ts` so full mixes land near -16 LUFS. */
const MAKEUP: Record<TrackId, number> = {
  title: 2.3, lobby: 1.5, farm: 0.7, wood: 0.9, crater: 0.9, 'boss-howler': 0.7, 'boss-harvester': 1, 'boss-heart': 0.7, victory: 1.3, defeat: 1.6
};

const COMPOSERS: Record<TrackId, () => Score> = {
  title, lobby, farm, wood, crater,
  'boss-howler': () => boss(0), 'boss-harvester': () => boss(1), 'boss-heart': () => boss(2), victory, defeat
};

export const TRACK_IDS = Object.keys(COMPOSERS) as TrackId[];

export function compose(id: TrackId): Score {
  return { ...COMPOSERS[id](), gain: MAKEUP[id] };
}
