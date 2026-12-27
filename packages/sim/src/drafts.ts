import type { DraftKind } from '@starbuds/shared';

import type { Player } from './types';
import type { World } from './world';

/** STUB (players workstream). Adds a draft to the player's queue and presents it if none is showing. */
export function queueDraft(_w: World, _p: Player, _kind: DraftKind): void {}
export function pickDraft(_w: World, _playerId: number, _draftId: number, _index: number): boolean {
  return false;
}
export function rerollDraft(_w: World, _playerId: number, _draftId: number): boolean {
  return false;
}
