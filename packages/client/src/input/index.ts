import { emptyInput } from '@starbuds/shared';
import type { PlayerInput } from '@starbuds/shared';

import type { CardLayout, GuestInput, InputAction, InputDevice, InputSource, ToScreen, ToWorld } from '../contracts';
import { GamepadInput } from './gamepad';
import { Guest, isGuestKey } from './guest';
import { KeyboardMouse } from './keyboardMouse';
import { PadAim } from './padAim';
import { TouchInput } from './touch';

class Input implements InputSource {
  private on = false;
  drafting: CardLayout | null = null;
  device: InputDevice = 'kbm';
  private guests: Guest[] = [];
  /** Stops waiting for another player. */
  private wait: AbortController | null = null;
  /** While waiting: the controller the host asked with and keeps, -1 for none. */
  private own = -1;
  private readonly listeners = new Set<(action: InputAction, from: GuestInput | null) => void>();
  private readonly kbm: KeyboardMouse;
  private readonly pad: GamepadInput;
  private readonly touch: TouchInput;
  private readonly input = emptyInput();
  private readonly padAim = new PadAim();

  get enabled(): boolean {
    return this.on;
  }

  set enabled(on: boolean) {
    this.on = on;
    if (!on) this.touch.hide();
  }

  get aiming(): boolean {
    if (this.device === 'touch') return this.touch.aiming;
    return this.device === 'gamepad' ? this.pad.aim.x !== 0 || this.pad.aim.y !== 0 : this.kbm.pointing;
  }

  constructor(canvas: HTMLCanvasElement) {
    const playing = (): boolean => this.enabled;
    const fire = (action: InputAction): void => {
      // The button somebody presses to join must not also press whatever has the focus.
      if (!this.wait || (this.own >= 0 && this.own === this.pad.index)) this.tell(action, null);
    };
    this.kbm = new KeyboardMouse(canvas, playing, fire, () => (this.device = 'kbm'));
    this.pad = new GamepadInput(playing, fire, () => (this.device = 'gamepad'), () => this.drafting);
    this.touch = new TouchInput(canvas, playing, fire, () => (this.device = 'touch'));
  }

  /** The returned object is reused by the next call. */
  sample(toWorld: ToWorld, origin: { x: number; y: number }, toScreen: ToScreen): PlayerInput {
    const { input, kbm, pad } = this;
    pad.poll();
    if (!this.enabled) {
      kbm.releaseAll();
      input.mx = input.my = 0;
      input.primary = input.secondary = input.dash = input.ultimate = false;
      return input;
    }
    if (this.device === 'touch') {
      this.touch.sample(input, origin, toScreen);
      return input;
    }
    this.touch.hide();
    let mx = (kbm.held('right') ? 1 : 0) - (kbm.held('left') ? 1 : 0);
    let my = (kbm.held('down') ? 1 : 0) - (kbm.held('up') ? 1 : 0);
    if (mx !== 0 && my !== 0) {
      mx *= Math.SQRT1_2;
      my *= Math.SQRT1_2;
    }
    if (mx === 0 && my === 0) {
      mx = pad.move.x;
      my = pad.move.y;
    }
    input.mx = mx;
    input.my = my;
    input.primary = kbm.held('primary') || pad.primary;
    input.secondary = kbm.held('secondary') || pad.secondary;
    input.dash = kbm.held('dash') || pad.dash;
    input.ultimate = kbm.held('ultimate') || pad.ultimate;

    if (this.device === 'gamepad') {
      this.padAim.apply(input, origin, pad.aim);
    } else {
      const at = toWorld(kbm.x, kbm.y);
      input.ax = at.x;
      input.ay = at.y;
    }
    kbm.endFrame();
    return input;
  }

  onAction(listener: (action: InputAction, from: GuestInput | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private tell(action: InputAction, from: GuestInput | null): void {
    for (const listener of this.listeners) listener(action, from);
  }

  awaitGuest(joined: (guest: GuestInput) => void): void {
    this.stopWaiting();
    const wait = new AbortController();
    this.wait = wait;
    const join = (pad: number | null): void => {
      wait.abort();
      this.wait = null;
      const guest: Guest = new Guest(pad, () => this.enabled, (action) => this.tell(action, guest), () => this.drafting);
      this.guests.push(guest);
      this.share();
      this.kbm.releaseAll();
      joined(guest);
    };
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
      // Capturing, so that the button that asked for a player does not hear it too.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat && !this.guests.some((g) => g.device === 'keys')) join(null);
    }, { signal: wait.signal, capture: true });
    // Whatever is held down while asking has to be let go first.
    const held = new Set(pressedPads());
    // A host who asked with a controller keeps it, until they pick up the mouse or the keyboard.
    this.own = this.device === 'gamepad' ? this.pad.index : -1;
    const poll = (): void => {
      if (wait.signal.aborted) return;
      if (this.device !== 'gamepad') this.own = -1;
      const now = pressedPads();
      const fresh = now.find((i) => i !== this.own && !held.has(i) && !this.guests.some((g) => g.padIndex === i));
      for (const i of held) if (!now.includes(i)) held.delete(i);
      if (fresh === undefined) requestAnimationFrame(poll);
      else join(fresh);
    };
    requestAnimationFrame(poll);
  }

  stopWaiting(): void {
    this.wait?.abort();
    this.wait = null;
  }

  dropGuest(guest: GuestInput): void {
    this.guests = this.guests.filter((g) => {
      if (g === guest) g.dispose();
      return g !== guest;
    });
    this.share();
  }

  /** The host keeps every control that nobody else has claimed. */
  private share(): void {
    this.pad.skip = new Set(this.guests.flatMap((g) => (g.padIndex === null ? [] : [g.padIndex])));
    this.kbm.reserved = this.guests.some((g) => g.padIndex === null) ? isGuestKey : null;
  }

  rumble(strength: number, ms: number): void {
    if (this.device === 'gamepad') this.pad.rumble(strength, ms);
    else if (this.device === 'touch') this.touch.rumble(strength, ms);
  }

  dispose(): void {
    this.stopWaiting();
    for (const guest of [...this.guests]) this.dropGuest(guest);
    this.kbm.dispose();
    this.pad.dispose();
    this.touch.dispose();
    this.listeners.clear();
  }
}

/** Controllers with a face button, Start or a trigger down. */
function pressedPads(): number[] {
  if (typeof navigator.getGamepads !== 'function') return [];
  return navigator.getGamepads().flatMap((p) => (p?.connected && p.buttons.length >= 10 && p.buttons.some((b) => b.pressed) ? [p.index] : []));
}

export function createInput(canvas: HTMLCanvasElement): InputSource {
  return new Input(canvas);
}
