import { STAGES, type EnemyKind } from '@starbuds/shared';

import type { GuestState } from '../contracts';

/** Every line that is voice rather than data. Dry, short, and never at the cost of being clear. */

/** `index` counts from 0. Says plainly when there is nothing after this one. */
export function stageCount(index: number): string {
  return index >= STAGES.length - 1 ? `Stage ${index + 1} of ${STAGES.length}, the last one` : `Stage ${index + 1} of ${STAGES.length}`;
}

export const NIGHT_LINES = [
  'The woods are still working it out.',
  'They have been practising.',
  'More eyes. Brighter ones.',
  'The crows have started taking turns.',
  'It knows your name. It says it wrong.'
];

export const KILLED_BY: Record<EnemyKind, string> = {
  crow: 'Death by crows. There is a word for that, and it is not a kind one.',
  fox: 'A fox got into the henhouse. Tale as old as time.',
  weasel: 'It came up through the floor. Rude.',
  skunk: 'You will be smelling that in the next life.',
  hawk: 'It drew a line. You stood on the line.',
  raccoon: 'Beaten to death with somebody\'s recycling.',
  owl: 'Screamed at by an owl until you stopped.',
  boar: 'Run over by a pig. Tell them it was a truck.',
  moth: 'You looked into the light. It looked back.',
  husk: 'The scarecrow finally did its job.',
  howler: 'Old Howler has eaten better, but not lately.',
  harvester: 'Harvested. It was in the name.',
  heart: 'The Heart took your thoughts and gave you none back.'
};
export const KILLED_BY_NOTHING = 'Nobody saw what happened. That is the version we are going with.';

export const VICTORY_LINE = 'The Heart is cold. The farm is quiet. The cows are, for now, just cows.';

export const DRAFT_LINES = {
  skill: ['Something clicks into place.', 'A thought arrives that is not yours. Keep it.', 'Your skull hums a new note.'],
  mutation: ['Something new is growing.', 'The meteor would like to try something.', 'It itches. Pick one.']
};

export const SETTING_HINTS = {
  quality: 'Auto adjusts itself.',
  reducedFlashing: 'No pulsing, no strobing, softer hits.',
  autoFire: 'Attacks by itself while an enemy is in range.',
  showStats: 'Frame rate, ping and traffic, top right.',
  shareStats: 'Anonymous. Never your name.'
};

/** What the lobby tells a second player at the same computer. */
export const COUCH_LINES: Record<GuestState, string> = {
  none: '',
  waiting: 'Player 2: press A on your controller. No controller? Press Enter to use the arrow keys.',
  pad: 'Player 2: left and right change your animal.',
  keys: 'Player 2: arrows walk and change your animal. Slash dashes, full stop is your ability, comma your ultimate. Attacks are automatic.'
};
