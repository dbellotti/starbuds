import type { Draft, GameEvent, Profile, RoomState } from '@starbuds/shared';

import type { CardLayout, ConnectionStatus, GameRenderer, GameUi, InputAction, LocalGuest, RenderFrame, Settings, UiActions } from '../contracts';
import { isPhone } from '../phone';
import { Ctx } from './ctx';
import type { OverlayName } from './ctx';
import { gem, h } from './dom';
import { createDraft } from './draft';
import type { DraftView } from './draft';
import { createHud } from './hud';
import type { Hud } from './hud';
import { createLobby } from './lobby';
import type { LobbyScreen } from './lobby';
import { focusFirst, isTextField, move } from './nav';
import type { Direction } from './nav';
import { createBuild, createHomescreen, createHowto, createLeave, createNews, createPause, createSettings, createSilo } from './overlays';
import type { Overlay } from './overlays';
import { createSummary } from './summary';
import type { SummaryScreen } from './summary';
import { createTitle } from './title';
import type { TitleScreen } from './title';
import { installFont } from './type/font';
import './css/base.css';
import './css/menus.css';
import './css/hud.css';
import './css/touch.css';

type View = 'title' | 'lobby' | 'playing' | 'summary';
const TOAST_SECONDS = 5;
type Device = 'kbm' | 'pad' | 'touch';

export function createUi(): GameUi {
  return new Ui();
}

class Ui implements GameUi {
  private root!: HTMLElement;
  private ctx!: Ctx;
  private title!: TitleScreen;
  private lobby!: LobbyScreen;
  private hud!: Hud;
  private draft!: DraftView;
  private summary!: SummaryScreen;
  private views!: Record<View, HTMLElement>;
  private readonly stage = h('div', 'ui-views');
  private readonly shade = h('div', 'ui-overlays');
  private readonly toasts = h('div', 'toasts');
  private readonly banner = h('div', 'banner', 'Lost the signal. Feeling around for it...');
  private readonly overlays = new Map<OverlayName, Overlay>();
  private readonly makers: Record<OverlayName, (ctx: Ctx) => Overlay> = {
    settings: createSettings, howto: createHowto, silo: createSilo, pause: createPause, build: createBuild, leave: createLeave,
    homescreen: createHomescreen, news: createNews
  };
  private stack: Array<{ name: OverlayName; from: Element | null }> = [];
  private view: View | null = null;
  private pausedSent = false;
  private lastKeyAt = 0;
  private lastBackAt = 0;

  mount(root: HTMLElement, actions: UiActions, renderer: Pick<GameRenderer, 'portrait' | 'icon'>): void {
    installFont();
    this.root = h('div', 'ui');
    this.root.dataset.device = isPhone() ? 'touch' : 'kbm';
    this.ctx = new Ctx(actions, renderer, (name, whose) => this.open(name, whose), () => this.back());
    this.title = createTitle(this.ctx, () => {
      this.build();
      this.lobby.startWhenPossible();
    });
    this.views = { title: this.title.el } as Record<View, HTMLElement>;
    this.shade.hidden = this.banner.hidden = true;
    this.banner.setAttribute('role', 'status');
    this.toasts.setAttribute('role', 'alert');
    this.stage.append(this.title.el);
    const turn = h('div', 'turn-phone', gem(), h('strong', '', 'Turn your phone sideways'), h('p', '', 'The night is wider than it is tall.'));
    this.root.append(this.stage, this.shade, this.banner, this.toasts, turn);
    root.append(this.root);

    window.addEventListener('keydown', (event) => this.onKey(event), true);
    const pointed = (event: PointerEvent): void => this.setDevice(event.pointerType === 'touch' ? 'touch' : 'kbm', false);
    window.addEventListener('pointermove', pointed, { passive: true });
    window.addEventListener('pointerdown', pointed, { passive: true });
    window.addEventListener('pointerup', (event) => this.secondFinger(event));
    window.matchMedia('(orientation: portrait)').addEventListener('change', (event) => event.matches && isPhone() && this.away());
    window.addEventListener('resize', () => this.resize());
    new ResizeObserver(() => this.resize()).observe(this.root);
    window.addEventListener('blur', () => this.away());
    window.addEventListener('gamepaddisconnected', () => this.away());
    document.addEventListener('visibilitychange', () => document.hidden && this.away());
    this.switchTo('title');
    this.resize();
  }

  setLoading(progress: number): void {
    this.title.setLoading(progress);
  }

  showTitle(joinCode: string | null): void {
    this.ctx.room = null;
    this.closeAll();
    this.lobby?.startWhenPossible(false);
    this.title.setBusy(false);
    this.title.show(joinCode);
    this.switchTo('title');
    focusFirst(this.title.el);
  }

  setRoom(room: RoomState | null, localId: number): void {
    const { ctx } = this;
    ctx.room = room;
    ctx.localId = localId;
    if (!room) return;
    this.build();
    const next: View = room.phase === 'summary' && !room.summary ? 'lobby' : room.phase;
    const changed = next !== this.view;
    if (changed) this.closeAll();
    if (next === 'lobby') this.lobby.refresh();
    this.hud.refresh();
    this.draft.refresh();
    if (changed) {
      if (next === 'playing') this.hud.reset();
      if (next === 'summary' && room.summary) this.summary.show(room.summary);
      this.switchTo(next);
    }
    if (changed) focusFirst(this.views[next]);
    this.refreshOverlay();
  }

  setProfile(profile: Profile): void {
    this.ctx.profile = profile;
    if (this.ctx.room) this.lobby?.refresh();
    this.refreshOverlay();
  }

  setSettings(settings: Settings): void {
    this.ctx.settings = settings;
    this.root.classList.toggle('is-calm', settings.reducedFlashing);
    this.refreshOverlay();
  }

  setStatus(status: ConnectionStatus): void {
    this.banner.hidden = status !== 'reconnecting';
    this.title.setBusy(status === 'connecting' && !this.ctx.room);
  }

  setDraft(draft: Draft | null, playerId?: number): void {
    if (!this.draft) return;
    this.draft.set(draft, playerId);
  }

  setGuests(guests: readonly LocalGuest[], asking: string | null): void {
    const { ctx } = this;
    // Hands go by where somebody sits, so nobody may inherit the cards of the one who left.
    if (ctx.guests.some((g) => g.id && !guests.some((x) => x.id === g.id))) this.draft?.clear();
    ctx.guests = guests.map((g) => ({ ...g }));
    ctx.asking = asking;
    if (!ctx.room) return;
    this.lobby?.refresh();
    this.hud?.refresh();
    this.refreshOverlay();
  }

  showError(message: string): void {
    this.ctx.sound('error');
    const toast = h('p', 'toast', message);
    this.toasts.append(toast);
    while (this.toasts.childElementCount > 3) this.toasts.firstElementChild?.remove();
    setTimeout(() => toast.remove(), TOAST_SECONDS * 1000);
    this.title.setBusy(false);
  }

  update(frame: RenderFrame, perf: { fps: number; pingMs: number; drawCalls: number; kbps: number }): void {
    if (this.view === 'playing') this.hud.update(frame, perf);
  }

  handleEvents(events: GameEvent[], localId: number): void {
    this.hud?.handleEvents(events, localId);
  }

  get capturesInput(): boolean {
    return this.view !== 'playing' || this.stack.length > 0 || this.soloDraft;
  }

  get drafting(): CardLayout | null {
    return this.soloDraft && this.stack.length === 0 ? this.ctx.cardLayout : null;
  }

  holdsPad(): void {
    this.setDevice('pad', this.root.dataset.keys === 'on');
  }

  handleAction(action: InputAction, from = 0): void {
    if (from && this.guestAction(action, from)) return;
    const now = performance.now();
    // Prompts follow what the host holds; everybody else has their own.
    if (from) this.root.dataset.keys = 'on';
    else if (now - this.lastKeyAt > 60) this.setDevice('pad', true);
    else this.setDevice('kbm', true);
    const playing = this.view === 'playing';

    // One Escape press may arrive as both 'pause' and 'nav-back'.
    if (action === 'pause' || action === 'nav-back') {
      if (now - this.lastBackAt < 60) return;
      this.lastBackAt = now;
      if (this.stack.length > 0) {
        this.ctx.sound('back');
        this.back();
      } else if (playing && action === 'pause') {
        this.ctx.sound('click');
        this.open('pause');
      }
      return;
    }
    if (action === 'build') {
      if (!playing) return;
      if (this.top === 'build') this.back();
      else if (this.stack.length === 0) this.open('build', from || this.ctx.localId);
      this.ctx.sound('click');
      return;
    }
    if (this.draft?.open && this.stack.length === 0) {
      if (action === 'card1') return this.draft.pick(0);
      if (action === 'card2') return this.draft.pick(1);
      if (action === 'card3') return this.draft.pick(2);
      if (action === 'reroll') return this.draft.reroll();
    }
    if (!this.capturesInput) return;
    // One press takes a card. A stick or a dash still held from the fight must not.
    if (this.drafting && this.ctx.guestPlayers.length > 0) return;
    const scope = this.scope;
    if (action === 'nav-accept') {
      const active = document.activeElement;
      if (active instanceof HTMLElement && scope.contains(active) && active !== scope) {
        if (isTextField(active)) move(scope, 'down');
        else active.click();
      } else focusFirst(scope);
      return;
    }
    if (action.startsWith('nav-')) {
      const before = document.activeElement;
      const dir = action.slice(4) as Direction;
      if (scope === this.lobby?.el && this.lobby.steer(dir)) return;
      move(scope, dir);
      if (document.activeElement !== before) this.ctx.sound('hover');
    }
  }

  /* ---------- Internals ---------- */

  /** What a guest's buttons do when they are not simply sharing the menu that is open. True if that is all. */
  private guestAction(action: InputAction, from: number): boolean {
    const { ctx } = this;
    if (this.stack.length > 0) return false;
    if (this.view === 'lobby') {
      const mine = ctx.guestPlayers.find((p) => p.id === from);
      const turn = action === 'nav-right' ? 1 : action === 'nav-left' ? -1 : 0;
      if (mine && turn) {
        this.lobby.turn(mine, turn);
      } else if (mine && action === 'nav-up') {
        ctx.sound('click');
        this.open('silo', mine.id);
      }
      return true;
    }
    if (action === 'pause' || action === 'build') return false;
    if (this.view === 'summary') return false;
    if (this.draft.open) this.draft.guest(from, action);
    return true;
  }

  /** Alone, nothing should bite you while you look elsewhere. */
  private away(): void {
    if (this.view === 'playing' && this.ctx.room?.solo && this.stack.length === 0 && !this.soloDraft) this.open('pause');
  }

  private get soloDraft(): boolean {
    return this.ctx.waits && this.draft?.open === true;
  }

  private get top(): OverlayName | undefined {
    return this.stack.at(-1)?.name;
  }

  private get scope(): HTMLElement {
    const top = this.top;
    if (top) return this.overlays.get(top)?.el ?? this.shade;
    return this.soloDraft ? this.draft.scope : this.views[this.view ?? 'title'];
  }

  /** Everything past the title is built on first use, so the title appears sooner. */
  private build(): void {
    if (this.lobby) return;
    const { ctx } = this;
    this.lobby = createLobby(ctx);
    this.draft = createDraft(ctx, () => {
      // With others here nobody's cards start out chosen: one press takes one.
      if (this.drafting && ctx.guestPlayers.length === 0) focusFirst(this.draft.scope);
    });
    this.hud = createHud(ctx, this.draft.coop, this.draft.guestCoops);
    this.hud.setTouch(this.root.dataset.device === 'touch');
    this.summary = createSummary(ctx, () => {
      this.lobby.startWhenPossible();
      ctx.actions.send({ type: 'back-to-lobby' });
    });
    const playing = h('div', 'playing', this.hud.el, this.draft.solo);
    this.views = { title: this.title.el, lobby: this.lobby.el, playing, summary: this.summary.el };
    this.stage.append(this.lobby.el, playing, this.summary.el);
    this.resize();
  }

  private switchTo(view: View): void {
    this.view = view;
    for (const [name, el] of Object.entries(this.views)) el.hidden = name !== view;
    this.root.dataset.view = view;
    if (view !== 'playing') this.draft?.clear();
    if (view === 'title') this.title.resize();
  }

  private open(name: OverlayName, whose = this.ctx.localId): void {
    if (this.stack.some((o) => o.name === name)) return;
    this.ctx.viewing = whose;
    let overlay = this.overlays.get(name);
    if (!overlay) {
      overlay = this.makers[name](this.ctx);
      this.overlays.set(name, overlay);
      this.shade.append(overlay.el);
    }
    this.stack.push({ name, from: document.activeElement });
    overlay.refresh();
    this.syncOverlays();
    focusFirst(overlay.el);
  }

  private back(): void {
    const closed = this.stack.pop();
    this.syncOverlays();
    if (closed?.from instanceof HTMLElement && closed.from.isConnected && this.capturesInput) closed.from.focus({ preventScroll: true });
    else if (this.capturesInput) focusFirst(this.scope);
  }

  private closeAll(): void {
    this.stack = [];
    this.syncOverlays();
  }

  private syncOverlays(): void {
    const top = this.top;
    for (const [name, overlay] of this.overlays) overlay.el.hidden = name !== top;
    this.shade.hidden = top === undefined;
    this.stage.inert = top !== undefined;
    if (!this.capturesInput && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const pause = this.view === 'playing' && this.ctx.room?.solo === true && top !== undefined;
    if (pause !== this.pausedSent) {
      this.pausedSent = pause;
      if (this.ctx.room) this.ctx.actions.send({ type: 'pause', paused: pause });
    }
  }

  private refreshOverlay(): void {
    const top = this.top;
    if (top) this.overlays.get(top)?.refresh();
  }

  /** The browser must not also press buttons or scroll: handleAction is the only driver. */
  private onKey(event: KeyboardEvent): void {
    this.lastKeyAt = performance.now();
    if (isTextField(document.activeElement)) return;
    if (['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.key)) event.preventDefault();
  }

  /** Browsers only make clicks out of the first finger, and that one is usually busy walking. */
  private secondFinger(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || event.isPrimary || !(event.target instanceof Element)) return;
    const pressed = event.target.closest<HTMLElement>('button, [data-f]');
    if (pressed?.contains(document.elementFromPoint(event.clientX, event.clientY))) pressed.click();
  }

  /** `keys` shows the focus style; the mouse hides it. */
  private setDevice(device: Device, keys: boolean): void {
    const { dataset } = this.root;
    if (dataset.device !== device) {
      dataset.device = device;
      this.hud?.setTouch(device === 'touch');
    }
    if ((dataset.keys === 'on') !== keys) dataset.keys = keys ? 'on' : 'off';
  }

  private resize(): void {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    this.title.resize();
    this.hud?.resize(rem, this.root.clientWidth, this.root.clientHeight);
  }
}
