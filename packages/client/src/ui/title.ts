import { installed, needsHomeScreen } from '../phone';
import { refreshPage, updateReady } from '../update';
import type { Ctx } from './ctx';
import { bindFill, gem, h } from './dom';
import { focusable, move } from './nav';
import { unreadNews } from './news';
import { LOGO_GEM, drawLogo } from './type/logo';

const NAME_KEY = 'starbuds.name';
const NAMES = ['Biscuit', 'Turnip', 'Gravy', 'Mudge', 'Pickle', 'Dumpling', 'Barley', 'Clod'];
const CODE_LENGTH = 4;

function rememberedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export interface TitleScreen {
  el: HTMLElement;
  setLoading(progress: number): void;
  show(joinCode: string | null): void;
  setBusy(busy: boolean): void;
  resize(): void;
}

/** `straightIn`: the next lobby should start its run at once. */
export function createTitle(ctx: Ctx, straightIn: () => void): TitleScreen {
  const suggestion = NAMES[Math.floor(Math.random() * NAMES.length)];
  let joinCode: string | null = null;
  let entering = false;

  const logo = h('canvas', 'logo-art');
  logo.setAttribute('role', 'img');
  logo.setAttribute('aria-label', 'Stardust Stampede');
  const bud = h('div', 'logo-bud', h('i', 'logo-ring'), gem());
  bud.style.left = `${LOGO_GEM.x * 100}%`;
  bud.style.top = `${LOGO_GEM.y * 100}%`;

  const fill = h('i', 'fill');
  const setFill = bindFill(fill);
  const loading = h('div', 'loading', h('p', '', 'Waking the animals'), h('div', 'trough', fill));

  const name = field('Your name', 'name-field', 16);
  name.input.placeholder = suggestion;
  name.input.value = rememberedName();
  const playerName = (): string => {
    const value = name.input.value.trim().replace(/\s+/g, ' ');
    try {
      localStorage.setItem(NAME_KEY, value);
    } catch {
      // Not remembered; harmless.
    }
    return value || suggestion;
  };

  const join = ctx.button('Join', () => ctx.actions.joinRoom(playerName(), joinCode ?? ''), 'primary big join-direct');
  /** First visit: a fight first, and choosing an animal once that means something. */
  const now = ctx.button('Play now', () => {
    straightIn();
    ctx.actions.startSolo(playerName());
  }, 'primary big now');
  const soloLabel = h('span', '', '');
  const solo = ctx.button(soloLabel, () => ctx.actions.startSolo(playerName()), 'big solo');
  const couch = ctx.button('Play together here', () => ctx.actions.startSolo(playerName(), true), 'big couch');
  const host = ctx.button('Host a room', () => ctx.actions.createRoom(playerName()), 'big');
  const openCode = ctx.button('Join with a code', () => setEntering(true), 'big');

  const code = field('Room code', 'code-field', CODE_LENGTH);
  code.input.placeholder = 'ABCD';
  code.input.autocapitalize = 'characters';
  const go = ctx.button('Join', submitCode, 'primary');
  const cancel = ctx.button('Back', () => setEntering(false), '', 'back');
  const codeRow = h('div', 'code-row', code.el, go, cancel);
  code.input.addEventListener('input', () => {
    code.input.value = code.input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });

  const newsDot = h('i', 'news-dot');
  const news = ctx.button(['What\'s new', newsDot], () => {
    ctx.open('news');
    showNewsDot();
  }, 'quiet');
  /** Opening the list is what marks it read. */
  const showNewsDot = (): void => {
    const unread = unreadNews(ctx.profile.runs > 0) > 0;
    newsDot.hidden = !unread;
    news.setAttribute('aria-label', unread ? 'What\'s new, with changes since your last visit' : 'What\'s new');
  };

  const refreshLabel = h('span', '', 'Refresh');
  const refreshDot = h('i', 'news-dot');
  refreshDot.hidden = true;
  const refresh = installed() && ctx.button([refreshLabel, refreshDot], () => {
    refreshLabel.textContent = 'Refreshing';
    void refreshPage().then((ok) => {
      if (!ok) refreshLabel.textContent = 'No connection';
    });
  }, 'quiet');
  /** Icons keep the game open for days, so it looks again whenever the player comes back to the title. */
  const lookForUpdate = async (): Promise<void> => {
    if (!refresh) return;
    const ready = await updateReady();
    refreshLabel.textContent = ready ? 'Update' : 'Refresh';
    refreshDot.hidden = !ready;
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !el.hidden) void lookForUpdate();
  });

  const small = h(
    'div', 'title-small',
    ctx.button('Settings', () => ctx.open('settings'), 'quiet'),
    ctx.button('How to play', () => ctx.open('howto'), 'quiet'),
    news,
    refresh,
    needsHomeScreen() && ctx.button('Full screen', () => ctx.open('homescreen'), 'quiet'),
    ctx.button('Privacy', () => void window.open('/privacy.html', '_blank', 'noopener'), 'quiet')
  );
  const busy = h('p', 'title-busy', 'Knocking on the barn door...');
  const menu = h('div', 'title-menu', name.el, h('div', 'title-main', join, now, solo, couch, host, openCode, codeRow), small, busy);
  const el = h(
    'section', 'screen title', h('div', 'title-shade'),
    h('div', 'title-column', h('h1', 'logo', logo, bud), h('p', 'title-line', 'The meteor hit the farm. The animals have opinions now.'), loading, menu)
  );
  menu.hidden = busy.hidden = true;

  name.submit = () => (joinCode ? join : now.hidden ? solo : now).click();
  code.submit = submitCode;

  function submitCode(): void {
    if (code.input.value.length !== CODE_LENGTH) {
      ctx.sound('error');
      code.input.focus();
      return;
    }
    ctx.actions.joinRoom(playerName(), code.input.value);
  }

  function setEntering(on: boolean): void {
    entering = on;
    layout();
    (on ? code.input : openCode).focus();
  }

  function layout(): void {
    join.hidden = !joinCode || entering;
    solo.hidden = couch.hidden = host.hidden = openCode.hidden = entering;
    codeRow.hidden = !entering;
    const fresh = !joinCode && ctx.profile.runs === 0;
    now.hidden = !fresh || entering;
    soloLabel.textContent = fresh ? 'Pick an animal' : 'Play solo';
    now.toggleAttribute('data-first', fresh);
    solo.classList.toggle('primary', !joinCode && !fresh);
    solo.toggleAttribute('data-first', !joinCode && !fresh);
    join.toggleAttribute('data-first', !!joinCode);
  }

  /** Text fields keep their keys to themselves so typing W does not walk the menu. */
  function field(label: string, className: string, max: number): { el: HTMLElement; input: HTMLInputElement; submit: () => void } {
    const input = focusable(h('input', ''));
    input.type = 'text';
    input.maxLength = max;
    input.spellcheck = false;
    input.autocomplete = 'off';
    const out = { el: h('label', `field ${className}`, h('span', '', label), input), input, submit: (): void => {} };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') out.submit();
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') move(el, event.key === 'ArrowDown' ? 'down' : 'up');
      else if (event.key === 'Escape' && entering) setEntering(false);
      else return;
      event.preventDefault();
    });
    input.addEventListener('focus', () => input.select());
    return out;
  }

  return {
    el,
    setLoading: setFill,
    show(next) {
      joinCode = next;
      entering = false;
      if (next) join.querySelector('.btn-face')?.replaceChildren(`Join room ${next}`);
      loading.hidden = true;
      menu.hidden = false;
      showNewsDot();
      void lookForUpdate();
      layout();
    },
    setBusy(on) {
      busy.hidden = !on;
      menu.classList.toggle('is-busy', on);
      for (const b of [join, now, solo, couch, host, openCode, go]) b.setAttribute('aria-disabled', String(on));
    },
    resize() {
      const width = logo.clientWidth * (window.devicePixelRatio || 1);
      if (width > 0 && Math.abs(width - logo.width) > 2) drawLogo(logo, width);
    }
  };
}
