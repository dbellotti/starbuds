import { h } from './dom';

export type Control =
  | 'move' | 'aim' | 'primary' | 'secondary' | 'dash' | 'ultimate' | 'build' | 'pause' | 'ping'
  | 'card1' | 'card2' | 'card3' | 'reroll' | 'reroll-menu';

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
  'reroll-menu': ['F', 'X', 'Tap']
};
/** Abbreviated where space is tight. */
const SHORT: Partial<Record<Control, readonly [string, string, string]>> = { primary: ['LMB', 'RT', 'Auto'], secondary: ['RMB', 'LT', 'Skill'] };

/** Key cap that follows the active device; CSS shows one of the three. */
export function key(control: Control, short = false): HTMLElement {
  const [kbm, pad, touch] = (short && SHORT[control]) || CONTROLS[control];
  return h('kbd', 'key', h('span', 'on-kbm', kbm), h('span', 'on-pad', pad), h('span', 'on-touch', touch));
}

/** Turns "Press {dash} to hop" into text and key caps. */
export function withKeys(line: string): Array<Node | string> {
  return line.split(/(\{[\w-]+\})/).filter(Boolean).map((part) =>
    part.startsWith('{') ? key(part.slice(1, -1) as Control) : part);
}
