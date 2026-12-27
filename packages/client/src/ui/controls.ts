import { h } from './dom';

export type Control =
  | 'move' | 'aim' | 'primary' | 'secondary' | 'dash' | 'ultimate' | 'build' | 'pause' | 'ping'
  | 'card1' | 'card2' | 'card3' | 'reroll' | 'reroll-menu';

/** [keyboard + mouse, gamepad]. Must match packages/client/src/input. */
export const CONTROLS: Record<Control, readonly [string, string]> = {
  move: ['WASD', 'Left stick'],
  aim: ['Mouse', 'Right stick'],
  primary: ['Left click', 'RT'],
  secondary: ['Right click', 'LT'],
  dash: ['Space', 'A'],
  ultimate: ['E', 'Y'],
  build: ['Tab', 'Back'],
  pause: ['Esc', 'Start'],
  ping: ['Q', 'RB'],
  card1: ['1', 'Left'],
  card2: ['2', 'Up'],
  card3: ['3', 'Right'],
  reroll: ['F', 'Down'],
  /** While a solo draft has the menu open the d-pad walks the cards, so reroll moves to a face button. */
  'reroll-menu': ['F', 'X']
};
/** Abbreviated where space is tight. */
const SHORT: Partial<Record<Control, readonly [string, string]>> = { primary: ['LMB', 'RT'], secondary: ['RMB', 'LT'] };

/** Key cap that follows the active device; CSS shows one half. */
export function key(control: Control, short = false): HTMLElement {
  const [kbm, pad] = (short && SHORT[control]) || CONTROLS[control];
  return h('kbd', 'key', h('span', 'on-kbm', kbm), h('span', 'on-pad', pad));
}

/** Turns "Press {dash} to hop" into text and key caps. */
export function withKeys(line: string): Array<Node | string> {
  return line.split(/(\{[\w-]+\})/).filter(Boolean).map((part) =>
    part.startsWith('{') ? key(part.slice(1, -1) as Control) : part);
}
