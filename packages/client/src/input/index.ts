import { emptyInput } from '@starbuds/shared';
import type { PlayerInput } from '@starbuds/shared';

import type { InputAction, InputDevice, InputSource, ToScreen, ToWorld } from '../contracts';
import { GamepadInput } from './gamepad';
import { KeyboardMouse } from './keyboardMouse';
import { TouchInput } from './touch';

/** How far ahead of the hero the pad's cursor sits: a nudge aims close, full tilt aims far. */
const PAD_NEAR = 70;
const PAD_FAR = 250;

class Input implements InputSource {
  private on = false;
  device: InputDevice = 'kbm';
  private readonly listeners = new Set<(action: InputAction) => void>();
  private readonly kbm: KeyboardMouse;
  private readonly pad: GamepadInput;
  private readonly touch: TouchInput;
  private readonly input = emptyInput();
  /** Pad aim survives letting go of the stick. */
  private aimX = 1;
  private aimY = 0;
  private aimReach = 160;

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
      for (const listener of this.listeners) listener(action);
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
      const tilt = Math.hypot(pad.aim.x, pad.aim.y);
      if (tilt > 0) {
        this.aimX = pad.aim.x / tilt;
        this.aimY = pad.aim.y / tilt;
        this.aimReach = PAD_NEAR + (PAD_FAR - PAD_NEAR) * tilt;
      } else if (mx !== 0 || my !== 0) {
        // Without the right stick, face where you walk.
        const len = Math.hypot(mx, my);
        this.aimX = mx / len;
        this.aimY = my / len;
      }
      input.ax = origin.x + this.aimX * this.aimReach;
      input.ay = origin.y + this.aimY * this.aimReach;
    } else {
      const at = toWorld(kbm.x, kbm.y);
      input.ax = at.x;
      input.ay = at.y;
    }
    kbm.endFrame();
    return input;
  }

  onAction(listener: (action: InputAction) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  rumble(strength: number, ms: number): void {
    if (this.device === 'gamepad') this.pad.rumble(strength, ms);
    else if (this.device === 'touch') this.touch.rumble(strength, ms);
  }

  dispose(): void {
    this.kbm.dispose();
    this.pad.dispose();
    this.touch.dispose();
    this.listeners.clear();
  }
}

export function createInput(canvas: HTMLCanvasElement): InputSource {
  return new Input(canvas);
}
