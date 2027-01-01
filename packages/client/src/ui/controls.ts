import type { GuestDevice } from '../contracts';
import { h } from './dom';

export type Control =
  | 'move' | 'aim' | 'primary' | 'secondary' | 'dash' | 'ultimate' | 'build' | 'pause' | 'ping'
  | 'card1' | 'card2' | 'card3' | 'reroll' | 'reroll-menu' | 'choose' | 'steer' | 'take';

/** [keyboard + mouse, gamepad, touch]. Must match packages/client/src/input. */
export const CONTROLS: Record<Control, readonly [string, string, string]> = {
  move: ['WASD', 'Left stick', 'Left thumb'],
  aim: ['Mouse', 'Right stick', 'Right thumb'],
  primary: ['Left click', 'RT', 'By itself'],
  secondary: ['Right click', 'LT', 'Skill'],
  dash: ['Space', 'A', 'Dash'],
  ultimate: ['E', 'Y', 'Gem'],
  build: ['Tab', 'Back', 'Menu'],
  pause: ['Esc', 'Start', 'Menu'],
  ping: ['Q', 'RB', 'Ping'],
  card1: ['1', 'Left', 'Tap'],
  card2: ['2', 'Up', 'Tap'],
  card3: ['3', 'Right', 'Tap'],
  reroll: ['F', 'Down', 'Tap'],
  /** While a solo draft has the menu open the d-pad walks the cards, so reroll moves to a face button. */
  'reroll-menu': ['F', 'X', 'Tap'],
  choose: ['W S', 'Left stick', 'Tap'],
  /** Changes animal in the lobby while two share a computer. */
  steer: ['A D', 'Left stick', 'Tap'],
  take: ['Enter', 'A', 'Tap']
};
/** Abbreviated where space is tight. */
const SHORT: Partial<Record<Control, readonly [string, string, string]>> = { primary: ['LMB', 'RT', 'Auto'], secondary: ['RMB', 'LT', 'Skill'] };

/** Must match packages/client/src/input/guest.ts. */
const GUEST_KEYS: Partial<Record<Control, string>> = {
  move: 'Arrows', secondary: '.', dash: '/', ultimate: ',', card1: '7', card2: '8', card3: '9', reroll: '0', choose: '\u2191 \u2193', steer: 'Arrows', take: '/', 'reroll-menu': '.'
};

/** Key cap that follows the active device; CSS shows one of the three. A guest's never changes: `device` settles it. */
export function key(control: Control, short = false, device?: GuestDevice): HTMLElement {
  if (device) return h('kbd', 'key', (device === 'keys' && GUEST_KEYS[control]) || ((short && SHORT[control]) || CONTROLS[control])[1]);
  const [kbm, pad, touch] = (short && SHORT[control]) || CONTROLS[control];
  return h('kbd', 'key', h('span', 'on-kbm', kbm), h('span', 'on-pad', pad), h('span', 'on-touch', touch));
}

/** Turns "Press {dash} to hop" into text and key caps. */
export function withKeys(line: string, device?: GuestDevice): Array<Node | string> {
  return line.split(/(\{[\w-]+\})/).filter(Boolean).map((part) =>
    part.startsWith('{') ? key(part.slice(1, -1) as Control, false, device) : part);
}
