import type { PlayerInput } from '@starbuds/shared';

import type { Stick } from './gamepad';

/** How far ahead of the hero the pad's cursor sits: a nudge aims close, full tilt aims far. */
const NEAR = 70;
const FAR = 250;

/** Where somebody without a mouse is pointing. Survives letting go of the stick. */
export class PadAim {
  private x = 1;
  private y = 0;
  private reach = 160;

  /** Fills in the aim. Without a tilted stick, face where you walk. */
  apply(input: PlayerInput, origin: { x: number; y: number }, stick: Stick | null): void {
    const tilt = stick ? Math.hypot(stick.x, stick.y) : 0;
    const walk = Math.hypot(input.mx, input.my);
    if (stick && tilt > 0) {
      this.x = stick.x / tilt;
      this.y = stick.y / tilt;
      this.reach = NEAR + (FAR - NEAR) * tilt;
    } else if (walk > 0) {
      this.x = input.mx / walk;
      this.y = input.my / walk;
    }
    input.ax = origin.x + this.x * this.reach;
    input.ay = origin.y + this.y * this.reach;
  }
}
