import type { CardLayout, InputAction } from '../contracts';

const DEAD = 0.22;
const REPEAT_FIRST_MS = 380;
const REPEAT_NEXT_MS = 120;
const DPAD: Partial<Record<number, InputAction>> = { 12: 'nav-up', 13: 'nav-down', 14: 'nav-left', 15: 'nav-right' };

/** Standard mapping: A B X Y, LB RB LT RT, Back Start, L3 R3, d-pad up down left right. */
const STACK: Partial<Record<number, InputAction>> = { 12: 'card1', 15: 'card2', 13: 'card3', 14: 'reroll' };
const ROW: typeof STACK = { 14: 'card1', 12: 'card2', 15: 'card3', 13: 'reroll' };
const PLAY: typeof STACK = { 5: 'ping', 8: 'build', 9: 'pause', ...STACK };
const MENU: Partial<Record<number, InputAction>> = {
  0: 'nav-accept', 1: 'nav-back', 2: 'reroll', 8: 'build', 9: 'pause'
};
/** Where a card lies is the way to press for it, whether or not the game waits. */
const DRAFT: Record<CardLayout, typeof MENU> = { row: { ...MENU, ...ROW }, stack: { ...MENU, ...STACK } };

export interface Stick {
  x: number;
  y: number;
}

/** Radial dead zone, rescaled so that motion starts at zero right at its edge. Returns the tilt, 0..1. */
export function readStick(x: number, y: number, out: Stick): number {
  const len = Math.hypot(x, y);
  if (!(len >= DEAD)) {
    out.x = 0;
    out.y = 0;
    return 0;
  }
  const k = Math.min(1, (len - DEAD) / (0.95 - DEAD));
  out.x = (x / len) * k;
  out.y = (y / len) * k;
  return k;
}

export class GamepadInput {
  readonly move: Stick = { x: 0, y: 0 };
  readonly aim: Stick = { x: 0, y: 0 };
  primary = false;
  secondary = false;
  dash = false;
  ultimate = false;
  /** Other people's controllers: never listen to them. */
  skip: ReadonlySet<number> = new Set();
  /** The one listened to, -1 before there is any. */
  index = -1;
  private raf = 0;
  private readonly was: boolean[] = [];
  private nav: InputAction | null = null;
  private navAt = 0;
  /** Buttons that opened or closed a menu must be let go before they act in the game. */
  private readonly muted = new Set<number>();
  private wasPlaying = false;
  private readonly off = new AbortController();

  constructor(
    private readonly playing: () => boolean,
    private readonly action: (action: InputAction) => void,
    private readonly active: () => void,
    /** Cards are up and the game waits for them: the d-pad picks one, as it does when nothing waits. */
    private readonly drafting: () => CardLayout | null,
    /** Listen to this controller and no other. */
    private readonly only = -1
  ) {
    const { signal } = this.off;
    window.addEventListener('gamepadconnected', () => this.start(), { signal });
    window.addEventListener('gamepaddisconnected', () => this.release(), { signal });
    // A pad that was already in use when the page loaded.
    if (this.pad()) this.start();
  }

  /** Menus are not sampled by the game loop, so the pad polls itself while one is connected. */
  private start(): void {
    if (this.raf) return;
    const loop = (): void => {
      this.raf = requestAnimationFrame(loop);
      this.poll();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private pad(): Gamepad | null {
    if (typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    if (this.only >= 0) return pads[this.only]?.connected ? pads[this.only] : null;
    if (this.skip.has(this.index)) this.index = -1;
    const current = this.index >= 0 ? pads[this.index] : null;
    if (current?.connected) return current;
    for (const p of pads) {
      if (p?.connected && !this.skip.has(p.index) && p.buttons.length >= 10) {
        this.index = p.index;
        return p;
      }
    }
    return null;
  }

  poll(): void {
    const pad = this.pad();
    if (!pad || !document.hasFocus()) {
      this.release();
      return;
    }
    const playing = this.playing();
    if (playing !== this.wasPlaying) {
      this.wasPlaying = playing;
      pad.buttons.forEach((b, i) => {
        if (b.pressed) this.muted.add(i);
      });
    }
    const drafting = playing ? null : this.drafting();
    let busy = false;
    for (let i = 0; i < pad.buttons.length; i += 1) {
      const pressed = pad.buttons[i].pressed || pad.buttons[i].value > 0.35;
      const edge = pressed && !this.was[i];
      this.was[i] = pressed;
      if (pressed) busy = true;
      else this.muted.delete(i);
      const action = edge ? (playing ? PLAY : drafting ? DRAFT[drafting] : MENU)[i] : undefined;
      if (action) {
        this.active();
        this.action(action);
      }
    }
    const down = (i: number): boolean => this.was[i] === true && !this.muted.has(i);
    this.primary = down(7);
    this.secondary = down(6);
    this.dash = down(0) || down(4);
    this.ultimate = down(3) || down(2);
    const moved = readStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0, this.move);
    const aimed = readStick(pad.axes[2] ?? 0, pad.axes[3] ?? 0, this.aim);
    if (busy || moved > 0 || aimed > 0) this.active();
    if (!playing) this.navigate(performance.now(), !drafting);
  }

  private navigate(now: number, dpad: boolean): void {
    const { x, y } = this.move;
    let dir: InputAction | null = null;
    if (Math.hypot(x, y) > 0.5) {
      if (Math.abs(x) > Math.abs(y)) dir = x > 0 ? 'nav-right' : 'nav-left';
      else dir = y > 0 ? 'nav-down' : 'nav-up';
    } else if (dpad) for (let i = 12; i < 16; i += 1) if (this.was[i] && !this.muted.has(i)) dir = DPAD[i] ?? null;
    if (dir === this.nav && (dir === null || now < this.navAt)) return;
    this.navAt = now + (dir === this.nav ? REPEAT_NEXT_MS : REPEAT_FIRST_MS);
    this.nav = dir;
    if (dir) this.action(dir);
  }

  release(): void {
    this.move.x = this.move.y = this.aim.x = this.aim.y = 0;
    this.primary = this.secondary = this.dash = this.ultimate = false;
    this.was.length = 0;
    this.nav = null;
  }

  rumble(strength: number, ms: number): void {
    const actuator = this.pad()?.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    const s = Math.min(1, Math.max(0, strength));
    actuator.playEffect('dual-rumble', { duration: Math.min(1000, ms), strongMagnitude: s, weakMagnitude: s * 0.7 })
      .catch(() => {});
  }

  dispose(): void {
    this.off.abort();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.release();
  }
}
