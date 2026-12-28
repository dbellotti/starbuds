import type { PlayerInput } from '@starbuds/shared';

import type { InputAction, ToScreen } from '../contracts';
import { STICK_RADIUS, TouchState } from './touchState';
import type { StickView, TouchButton } from './touchState';
import './touch.css';

const isInterface = (t: EventTarget | null): boolean => t instanceof Element && t.closest('button, a, input, [data-f]') !== null;

/** Listens to fingers and draws the sticks under them. The buttons are the HUD's, marked with `data-touch`. */
export class TouchInput {
  private readonly state = new TouchState();
  private readonly layer = document.createElement('div');
  private readonly sticks: Record<'move' | 'aim', HTMLElement>;
  private readonly reticle = document.createElement('i');
  private readonly pressed = new Map<number, Element>();
  private readonly off = new AbortController();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly playing: () => boolean,
    private readonly action: (action: InputAction) => void,
    private readonly active: () => void
  ) {
    const stick = (): HTMLElement => {
      const el = document.createElement('div');
      el.className = 'stick';
      el.append(document.createElement('i'));
      return el;
    };
    this.sticks = { move: stick(), aim: stick() };
    this.reticle.className = 'reticle';
    this.layer.className = 'touch-layer';
    this.layer.append(this.sticks.move, this.sticks.aim, this.reticle);
    canvas.after(this.layer);
    this.draw(null);

    const { signal } = this.off;
    window.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') this.state.move(e.pointerId, e.clientX, e.clientY);
    }, { signal, passive: true });
    window.addEventListener('pointerup', (e) => {
      this.state.up(e.pointerId, performance.now());
      this.lift(e.pointerId);
    }, { signal });
    window.addEventListener('pointercancel', (e) => {
      this.state.cancel(e.pointerId);
      this.lift(e.pointerId);
    }, { signal });
    window.addEventListener('blur', () => this.release(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.release();
    }, { signal });
    // Safari zooms on pinch whatever the viewport tag says.
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { signal });
  }

  get aiming(): boolean {
    return this.state.aiming(performance.now());
  }

  sample(input: PlayerInput, origin: { x: number; y: number }, toScreen: ToScreen): void {
    this.state.sample(input, origin, performance.now());
    const at = this.state.preview();
    this.draw(at && toScreen(origin.x + at.x, origin.y + at.y));
  }

  /** Thumbs may rest on the glass while cards are up, and carry on where they were afterwards. */
  hide(): void {
    this.layer.hidden = true;
  }

  rumble(strength: number, ms: number): void {
    // Phones have one strength, so weak means short.
    if (typeof navigator.vibrate === 'function') navigator.vibrate(Math.round(Math.min(200, ms * strength)));
  }

  release(): void {
    this.state.clear();
    for (const id of [...this.pressed.keys()]) this.lift(id);
  }

  dispose(): void {
    this.off.abort();
    this.release();
    this.layer.remove();
  }

  private onDown(e: PointerEvent): void {
    if (e.pointerType !== 'touch') return;
    this.active();
    if (!this.playing()) return;
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-touch]') : null;
    if (button) {
      const what = button.dataset.touch as TouchButton | 'ping';
      this.pressed.set(e.pointerId, button);
      button.classList.add('is-pressed');
      if (what === 'ping') this.action('ping');
      else this.state.down(e.pointerId, what, e.clientX, e.clientY);
    } else if (!isInterface(e.target)) {
      this.state.down(e.pointerId, e.clientX < window.innerWidth * 0.5 ? 'move' : 'aim', e.clientX, e.clientY);
    }
  }

  private lift(id: number): void {
    this.pressed.get(id)?.classList.remove('is-pressed');
    this.pressed.delete(id);
  }

  private draw(target: { x: number; y: number } | null): void {
    this.layer.hidden = false;
    for (const role of ['move', 'aim'] as const) place(this.sticks[role], this.state.stick(role));
    this.reticle.hidden = target === null;
    if (target) this.reticle.style.transform = `translate(${target.x.toFixed(1)}px,${target.y.toFixed(1)}px)`;
  }
}

function place(el: HTMLElement, view: StickView | null): void {
  el.hidden = view === null;
  if (!view) return;
  el.style.transform = `translate(${view.x.toFixed(1)}px,${view.y.toFixed(1)}px)`;
  const k = Math.min(1, STICK_RADIUS / Math.max(1, Math.hypot(view.dx, view.dy)));
  (el.firstElementChild as HTMLElement).style.transform = `translate(${(view.dx * k).toFixed(1)}px,${(view.dy * k).toFixed(1)}px)`;
}
