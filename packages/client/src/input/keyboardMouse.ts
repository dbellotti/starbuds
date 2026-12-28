import type { InputAction } from '../contracts';

export type Held = 'up' | 'down' | 'left' | 'right' | 'primary' | 'secondary' | 'dash' | 'ultimate';

/** `code` values are physical positions, so WASD stays WASD-shaped on every keyboard layout. */
const HOLD: Partial<Record<string, Held>> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right',
  ArrowRight: 'right', Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash', KeyE: 'ultimate', KeyR: 'ultimate',
  // No mouse needed: the aim finds the nearest enemy by itself (assist.ts).
  KeyJ: 'primary', KeyK: 'secondary', KeyL: 'ultimate'
};
const PLAY: Partial<Record<string, InputAction>> = {
  Escape: 'pause', KeyP: 'pause', Tab: 'build', KeyQ: 'ping', Digit1: 'card1', Digit2: 'card2', Digit3: 'card3',
  Numpad1: 'card1', Numpad2: 'card2', Numpad3: 'card3', KeyF: 'reroll'
};
const MENU: Partial<Record<string, InputAction>> = {
  ArrowUp: 'nav-up', ArrowDown: 'nav-down', ArrowLeft: 'nav-left', ArrowRight: 'nav-right', KeyW: 'nav-up',
  KeyS: 'nav-down', KeyA: 'nav-left', KeyD: 'nav-right', Enter: 'nav-accept', NumpadEnter: 'nav-accept',
  Space: 'nav-accept'
};
const BUTTONS: Partial<Record<number, Held>> = { 0: 'primary', 2: 'secondary' };

const POINTING_MS = 2500;
/** Someone who fights with the mouse keeps the aim even while it rests. */
const CLICKING_MS = 20_000;
/** Browsers follow a tap with a pretend mouse click. */
const ECHO_MS = 1000;

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.matches('input:not([type=range]):not([type=checkbox]), textarea, select') || t.isContentEditable);
/** Clicks on interface elements must not swing a spear. */
const isInterface = (t: EventTarget | null): boolean =>
  t instanceof Element && t.closest('button, a, input, label, select, [role=button], [data-f]') !== null;

export class KeyboardMouse {
  x = window.innerWidth / 2;
  y = window.innerHeight / 2;
  /** A second player on this keyboard owns some of the keys. */
  reserved: ((code: string) => boolean) | null = null;
  private readonly down = new Set<Held>();
  /** Several keys can hold the same thing; count by physical key. */
  private readonly keys = new Map<string, Held>();
  /** Pressed since the last read, even if already released. */
  private readonly tapped = new Set<Held>();
  private pointedAt = -Infinity;
  private clickedAt = -Infinity;
  private touchedAt = -Infinity;
  private readonly off = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly playing: () => boolean,
    private readonly action: (action: InputAction) => void,
    private readonly active: () => void
  ) {
    const { signal } = this.off;
    window.addEventListener('keydown', (e) => this.onKeyDown(e), { signal });
    window.addEventListener('keyup', (e) => this.release(e.code), { signal });
    const touched = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') this.touchedAt = performance.now();
    };
    window.addEventListener('pointerdown', touched, { signal });
    window.addEventListener('pointerup', touched, { signal });
    window.addEventListener('mousedown', (e) => this.onMouseDown(e), { signal });
    window.addEventListener('mouseup', (e) => this.release(`Mouse${e.button}`), { signal });
    window.addEventListener('pointermove', (e) => this.onMove(e), { signal, passive: true });
    window.addEventListener('contextmenu', (e) => {
      if (this.playing() || e.target === this.canvas) e.preventDefault();
    }, { signal });
    window.addEventListener('blur', () => this.releaseAll(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    }, { signal });
  }

  /** Is it held now, or was it tapped since the last `endFrame`? */
  held(what: Held): boolean {
    return this.down.has(what) || this.tapped.has(what);
  }

  /** The mouse moved lately, or is what they fight with. */
  get pointing(): boolean {
    for (const id of this.keys.keys()) if (id.startsWith('Mouse')) return true;
    const now = performance.now();
    return now - this.pointedAt < POINTING_MS || now - this.clickedAt < CLICKING_MS;
  }

  endFrame(): void {
    this.tapped.clear();
  }

  releaseAll(): void {
    this.keys.clear();
    this.down.clear();
    this.tapped.clear();
  }

  dispose(): void {
    this.off.abort();
    this.releaseAll();
  }

  private press(id: string, what: Held): void {
    this.keys.set(id, what);
    this.down.add(what);
    this.tapped.add(what);
  }

  private release(id: string): void {
    const what = this.keys.get(id);
    if (!what) return;
    this.keys.delete(id);
    for (const other of this.keys.values()) if (other === what) return;
    this.down.delete(what);
  }

  private onKeyDown(e: KeyboardEvent): void {
    // Leave browser shortcuts such as Ctrl+R alone.
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.reserved?.(e.code)) return;
    const playing = this.playing();
    const hold = HOLD[e.code];
    const action = PLAY[e.code] ?? (playing ? undefined : MENU[e.code]);
    // Space scrolls and clicks the focused button, Tab walks off the page, slash and quote open Firefox find.
    if (hold && playing) e.preventDefault();
    if (action || e.code === 'Slash' || e.code === 'Quote' || (playing && e.code === 'Backspace')) e.preventDefault();
    this.active();
    if (hold && playing && !e.repeat) this.press(e.code, hold);
    if (action && (!e.repeat || (action.startsWith('nav-') && action !== 'nav-accept'))) this.action(action);
  }

  private onMouseDown(e: MouseEvent): void {
    if (performance.now() - this.touchedAt < ECHO_MS) return;
    this.x = e.clientX;
    this.y = e.clientY;
    this.active();
    if (!this.playing() || isInterface(e.target)) return;
    const what = BUTTONS[e.button];
    // Also stops middle-click autoscroll and text selection.
    e.preventDefault();
    this.clickedAt = performance.now();
    if (what) this.press(`Mouse${e.button}`, what);
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    const moved = Math.abs(e.clientX - this.x) + Math.abs(e.clientY - this.y);
    this.x = e.clientX;
    this.y = e.clientY;
    if (moved <= 2) return;
    this.pointedAt = performance.now();
    this.active();
  }
}
