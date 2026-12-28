import { emptyInput } from '@starbuds/shared';
import type { PlayerInput } from '@starbuds/shared';

import type { GuestDevice, InputAction, InputDevice, InputSource, ToScreen, ToWorld } from '../contracts';
import { GamepadInput } from './gamepad';
import { Guest, isGuestKey } from './guest';
import { KeyboardMouse } from './keyboardMouse';
import { PadAim } from './padAim';
import { TouchInput } from './touch';

class Input implements InputSource {
  private on = false;
  device: InputDevice = 'kbm';
  guest: Guest | null = null;
  /** Stops waiting for a second player. */
  private wait: AbortController | null = null;
  private readonly listeners = new Set<(action: InputAction, guest: boolean) => void>();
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
      if (!this.wait) this.tell(action, false);
    };
    this.kbm = new KeyboardMouse(canvas, playing, fire, () => (this.device = 'kbm'));
    this.pad = new GamepadInput(playing, fire, () => (this.device = 'gamepad'));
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

  onAction(listener: (action: InputAction, guest: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private tell(action: InputAction, guest: boolean): void {
    for (const listener of this.listeners) listener(action, guest);
  }

  awaitGuest(joined: (how: GuestDevice) => void): void {
    this.dropGuest();
    const wait = new AbortController();
    this.wait = wait;
    const join = (pad: number | null): void => {
      wait.abort();
      this.wait = null;
      this.pad.skip = pad ?? -1;
      this.kbm.reserved = pad === null ? isGuestKey : null;
      this.kbm.releaseAll();
      this.guest = new Guest(pad, () => this.enabled, (action) => this.tell(action, true));
      joined(this.guest.device);
    };
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
      // Capturing, so that the button that asked for a player does not hear it too.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) join(null);
    }, { signal: wait.signal, capture: true });
    // Whatever is held down while asking has to be let go first.
    const held = new Set(pressedPads());
    const poll = (): void => {
      if (wait.signal.aborted) return;
      const now = pressedPads();
      const fresh = now.find((i) => !held.has(i));
      for (const i of held) if (!now.includes(i)) held.delete(i);
      if (fresh === undefined) requestAnimationFrame(poll);
      else join(fresh);
    };
    requestAnimationFrame(poll);
  }

  dropGuest(): void {
    this.wait?.abort();
    this.wait = null;
    this.guest?.dispose();
    this.guest = null;
    this.pad.skip = -1;
    this.kbm.reserved = null;
  }

  rumble(strength: number, ms: number): void {
    if (this.device === 'gamepad') this.pad.rumble(strength, ms);
    else if (this.device === 'touch') this.touch.rumble(strength, ms);
  }

  dispose(): void {
    this.dropGuest();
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
