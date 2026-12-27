import { STAGES, type RoomState, type Snapshot } from '@starbuds/shared';
import type { MusicScene } from '../contracts';

/** Which music fits the moment. */
export function sceneOf(room: RoomState | null, snapshot: Snapshot | null): MusicScene {
  if (!room) return 'title';
  if (room.phase === 'summary') return room.summary?.victory ? 'victory' : 'defeat';
  if (room.phase === 'lobby' || !snapshot) return 'lobby';
  const { phase, index } = snapshot.stage;
  if (phase === 'boss') return 'boss';
  // The run is won when the last boss drops, so the music does not go back to the crater to wait for the summary.
  if (phase === 'cleared' && index === STAGES.length - 1) return 'victory';
  return STAGES[index].biome;
}
