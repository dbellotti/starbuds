import { emptyProfile } from '@starbuds/shared';
import type { ClassId, Profile, RoomPlayer, RoomState } from '@starbuds/shared';

import { DEFAULT_SETTINGS } from '../contracts';
import type { CardLayout, GameRenderer, LocalGuest, Settings, UiActions, UiSound } from '../contracts';
import { gem, h } from './dom';
import type { Child } from './dom';
import { focusable } from './nav';

export type OverlayName = 'settings' | 'howto' | 'silo' | 'pause' | 'build' | 'leave' | 'homescreen' | 'news';

const BUCKETS = [48, 64, 96, 128, 192, 256, 384, 512];

/** Shared by every screen: current state, art, and the few things a screen may ask of the shell. */
export class Ctx {
  settings: Settings = { ...DEFAULT_SETTINGS };
  profile: Profile = emptyProfile();
  room: RoomState | null = null;
  localId = 0;
  /** Everyone else at this computer, in the order they sat down. */
  guests: readonly LocalGuest[] = [];
  /** The name suggested for a player being waited for, null while nobody is. */
  asking: string | null = null;
  /** Whose Silo or build is open. */
  viewing = 0;
  private readonly art = new Map<string, HTMLCanvasElement>();

  constructor(
    readonly actions: UiActions,
    private readonly renderer: Pick<GameRenderer, 'portrait' | 'icon'>,
    readonly open: (name: OverlayName, whose?: number) => void,
    readonly back: () => void
  ) {}

  get me(): RoomPlayer | undefined {
    return this.room?.players.find((p) => p.id === this.localId);
  }

  get isHost(): boolean {
    return this.room?.solo === true || this.me?.isHost === true;
  }

  get cardLayout(): CardLayout {
    return this.waits && this.guestPlayers.length === 0 ? 'row' : 'stack';
  }

  guest(id: number): LocalGuest | undefined {
    return id === 0 ? undefined : this.guests.find((g) => g.id === id);
  }

  /** The guests the room knows about, in the order they sat down. */
  get guestPlayers(): RoomPlayer[] {
    return this.guests.flatMap((g) => this.room?.players.find((p) => g.id !== 0 && p.id === g.id) ?? []);
  }

  /** The player whose Silo or build is open. */
  get viewed(): RoomPlayer | undefined {
    return this.guestPlayers.find((p) => p.id === this.viewing) ?? this.me;
  }

  profileOf(id: number): Profile {
    return this.guest(id)?.profile ?? this.profile;
  }

  /** Nobody else in the run at all, online or on the couch. */
  get alone(): boolean {
    return this.room?.solo === true && this.room.players.length < 2;
  }

  /** Everybody in the run is at this computer, so it stands still while anybody has cards. */
  get waits(): boolean {
    const { room, localId } = this;
    if (!room || room.solo) return room?.solo === true;
    return this.guestPlayers.length > 0 && room.players.every((p) => p.id === localId || p.couch === localId);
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

/** One button per player at this computer, to switch whose Silo or build is shown. Hidden while there is only one. */
export function whoTabs(ctx: Ctx, changed: () => void): { el: HTMLElement; refresh(): void } {
  const el = h('div', 'who-tabs');
  let shown = '';
  return {
    el,
    refresh() {
      const { me, guestPlayers } = ctx;
      el.hidden = guestPlayers.length === 0;
      const people = me && guestPlayers.length > 0 ? [me, ...guestPlayers] : [];
      const next = people.map((p) => p.id + p.classId + p.name).join('|');
      if (next !== shown) {
        shown = next;
        el.replaceChildren(...people.map((p) => {
          const tab = ctx.button([gem(), p.name], () => {
            ctx.viewing = p.id;
            changed();
          });
          tab.dataset.gem = p.classId;
          return tab;
        }));
      }
      [...el.children].forEach((tab, i) => {
        tab.classList.toggle('is-on', people[i]?.id === ctx.viewed?.id);
        tab.setAttribute('aria-pressed', String(people[i]?.id === ctx.viewed?.id));
      });
    }
  };
}
