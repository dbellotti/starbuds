import { emptyInput } from '@starbuds/shared';
import type { PlayerInput } from '@starbuds/shared';

import type { CardLayout, GuestDevice, GuestInput, InputAction } from '../contracts';
import { GamepadInput } from './gamepad';
import { PadAim } from './padAim';

type Held = 'up' | 'down' | 'left' | 'right' | 'secondary' | 'dash' | 'ultimate';

/** The right end of the keyboard: one hand walks, the other has three keys next to it. Attacks and aim are automatic. */
const KEYS: Partial<Record<string, Held>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Slash: 'dash', ShiftRight: 'dash', Period: 'secondary', Comma: 'ultimate'
};
/** Cards online, where nothing pauses and the arrows are busy. */
const PLAY: Partial<Record<string, InputAction>> = { Digit7: 'card1', Digit8: 'card2', Digit9: 'card3', Digit0: 'reroll' };
const MENU: Partial<Record<string, InputAction>> = {
  ArrowUp: 'nav-up', ArrowDown: 'nav-down', ArrowLeft: 'nav-left', ArrowRight: 'nav-right',
  Slash: 'nav-accept', ShiftRight: 'nav-accept', Period: 'reroll', Comma: 'nav-back'
};

/** Keys the host gives up while a guest plays on this keyboard. */
export const isGuestKey = (code: string): boolean => code in KEYS;

/** Another player at this computer, on a controller of their own or on the arrow keys. */
export class Guest implements GuestInput {
  readonly device: GuestDevice;
  private readonly pad: GamepadInput | null;
  private readonly aim = new PadAim();
  private readonly input = emptyInput();
  private readonly keys = new Set<string>();
  private readonly tapped = new Set<Held>();
  private readonly off = new AbortController();

  /** `padIndex` null means the arrow keys. */
  constructor(readonly padIndex: number | null, private readonly playing: () => boolean, private readonly action: (action: InputAction) => void, drafting: () => CardLayout | null) {
    this.device = padIndex === null ? 'keys' : 'pad';
    this.pad = padIndex === null ? null : new GamepadInput(playing, action, () => {}, drafting, padIndex);
    if (this.pad) return;
    const { signal } = this.off;
    window.addEventListener('keydown', (e) => this.onKey(e), { signal });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    window.addEventListener('blur', () => this.release(), { signal });
  }

  get aiming(): boolean {
    return this.pad !== null && (this.pad.aim.x !== 0 || this.pad.aim.y !== 0);
  }

  sample(origin: { x: number; y: number }): PlayerInput {
    const { input, pad } = this;
    pad?.poll();
    if (!this.playing()) {
      this.release();
      input.mx = input.my = 0;
      input.primary = input.secondary = input.dash = input.ultimate = false;
      return input;
    }
    if (pad) {
      input.mx = pad.move.x;
      input.my = pad.move.y;
      input.primary = pad.primary;
    } else {
      const mx = this.axis('right') - this.axis('left');
      const my = this.axis('down') - this.axis('up');
      const k = mx !== 0 && my !== 0 ? Math.SQRT1_2 : 1;
      input.mx = mx * k;
      input.my = my * k;
      input.primary = false;
    }
    input.secondary = pad ? pad.secondary : this.held('secondary');
    input.dash = pad ? pad.dash : this.held('dash');
    input.ultimate = pad ? pad.ultimate : this.held('ultimate');
    this.tapped.clear();
    this.aim.apply(input, origin, pad?.aim ?? null);
    return input;
  }

  rumble(strength: number, ms: number): void {
    this.pad?.rumble(strength, ms);
  }

  dispose(): void {
    this.off.abort();
    this.pad?.dispose();
    this.release();
  }

  private axis(what: Held): number {
    return this.held(what) ? 1 : 0;
  }

  /** Down now, or tapped since the last sample. */
  private held(what: Held): boolean {
    if (this.tapped.has(what)) return true;
    for (const code of this.keys) if (KEYS[code] === what) return true;
    return false;
  }

  private release(): void {
    this.keys.clear();
    this.tapped.clear();
  }

  private onKey(e: KeyboardEvent): void {
    const what = KEYS[e.code];
    const card = PLAY[e.code];
    if ((!what && !card) || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (card || !what) {
      if (card && !e.repeat) this.action(card);
      return;
    }
    if (!this.playing()) {
      const action = MENU[e.code];
      if (action && (!e.repeat || (action.startsWith('nav-') && action !== 'nav-accept' && action !== 'nav-back'))) this.action(action);
      return;
    }
    if (e.repeat) return;
    this.keys.add(e.code);
    this.tapped.add(what);
  }
}
