import { emptyProfile } from '@starbuds/shared';
import type { ClassId, Profile, RoomPlayer, RoomState } from '@starbuds/shared';

import { DEFAULT_SETTINGS } from '../contracts';
import type { GameRenderer, GuestState, Settings, UiActions, UiSound } from '../contracts';
import { h } from './dom';
import type { Child } from './dom';
import { focusable } from './nav';

export type OverlayName = 'settings' | 'howto' | 'silo' | 'pause' | 'build' | 'leave' | 'homescreen';

const BUCKETS = [48, 64, 96, 128, 192, 256, 384, 512];

/** Shared by every screen: current state, art, and the few things a screen may ask of the shell. */
export class Ctx {
  settings: Settings = { ...DEFAULT_SETTINGS };
  profile: Profile = emptyProfile();
  room: RoomState | null = null;
  localId = 0;
  /** Second player at this computer. */
  guestId = 0;
  guest: GuestState = 'none';
  private readonly art = new Map<string, HTMLCanvasElement>();

  constructor(
    readonly actions: UiActions,
    private readonly renderer: Pick<GameRenderer, 'portrait' | 'icon'>,
    readonly open: (name: OverlayName) => void,
    readonly back: () => void
  ) {}

  get me(): RoomPlayer | undefined {
    return this.room?.players.find((p) => p.id === this.localId);
  }

  get isHost(): boolean {
    return this.room?.solo === true || this.me?.isHost === true;
  }

  /** Nobody else in the run at all, online or on the couch. */
  get alone(): boolean {
    return this.room?.solo === true && this.room.players.length < 2;
  }

  sound(sound: UiSound): void {
    this.actions.sound(sound);
  }

  /** A fresh canvas each call, so the same icon can appear in several places. `rem` is its display size. */
  icon(id: string, rem: number, className = ''): HTMLCanvasElement {
    return this.copy(`i:${id}`, rem, className, (px) => this.renderer.icon(id, px));
  }

  portrait(classId: ClassId, rem: number, className = ''): HTMLCanvasElement {
    return this.copy(`p:${classId}`, rem, className, (px) => this.renderer.portrait(classId, px));
  }

  private copy(id: string, rem: number, className: string, draw: (px: number) => HTMLCanvasElement): HTMLCanvasElement {
    const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) * (window.devicePixelRatio || 1);
    const px = BUCKETS.find((size) => size >= rem * unit) ?? 512;
    const cacheKey = `${id}:${px}`;
    let source = this.art.get(cacheKey);
    if (!source) {
      const drawn = draw(px);
      source = document.createElement('canvas');
      source.width = drawn.width;
      source.height = drawn.height;
      source.getContext('2d')?.drawImage(drawn, 0, 0);
      this.art.set(cacheKey, source);
    }
    const out = h('canvas', `art ${className}`);
    out.width = source.width;
    out.height = source.height;
    out.style.width = out.style.height = `${rem}rem`;
    out.getContext('2d')?.drawImage(source, 0, 0);
    return out;
  }

  /** Every button in the game. Plays its sound, and is reachable by keyboard and gamepad. */
  button(label: Child | Child[], onClick: () => void, className = '', sound: UiSound | null = 'click'): HTMLButtonElement {
    const el = focusable(h('button', `btn ${className}`, h('span', 'btn-face', ...(Array.isArray(label) ? label : [label]))));
    el.type = 'button';
    this.wire(el, onClick, sound);
    return el;
  }

  /** Sound and click behaviour for anything button-like. `aria-disabled` things can be focused but refuse. */
  wire(el: HTMLElement, onClick: () => void, sound: UiSound | null = 'click'): void {
    el.addEventListener('pointerenter', () => this.sound('hover'));
    el.addEventListener('click', () => {
      if (el.getAttribute('aria-disabled') === 'true') {
        this.sound('error');
        return;
      }
      if (sound) this.sound(sound);
      onClick();
    });
  }
}

export function setDisabled(el: HTMLElement, disabled: boolean): void {
  el.setAttribute('aria-disabled', String(disabled));
}

/** Modal frame: a leather strap with the title, then the body. */
export function modal(title: string, className: string, ...body: Child[]): HTMLElement {
  const el = h('section', `modal panel ${className}`, h('h2', 'strap', title), ...body);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', title);
  return el;
}
