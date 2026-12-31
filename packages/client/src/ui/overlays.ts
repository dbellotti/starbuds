import { CLASSES, META_IDS, META_UPGRADES, MUTATIONS } from '@starbuds/shared';

import type { Settings } from '../contracts';
import { key } from './controls';
import type { Control } from './controls';
import { modal, setDisabled, whoTabs } from './ctx';
import type { Ctx } from './ctx';
import { gem, h } from './dom';
import { focusable, setAdjust } from './nav';
import { NEWS, markNewsRead, newsDate, unreadNews } from './news';
import { stacksOf, statLines } from './stats';
import { SETTING_HINTS } from './words';

export interface Overlay {
  el: HTMLElement;
  refresh(): void;
}

const closeRow = (ctx: Ctx, label = 'Done'): HTMLElement => h('footer', 'modal-foot', ctx.button(label, () => ctx.back(), '', 'back'));

/* ---------- Settings ---------- */

export function createSettings(ctx: Ctx): Overlay {
  const refreshers: Array<() => void> = [];
  const save = (patch: Partial<Settings>): void => {
    ctx.settings = { ...ctx.settings, ...patch };
    ctx.actions.changeSettings(ctx.settings);
    for (const refresh of refreshers) refresh();
  };

  type NumberKey = 'master' | 'music' | 'sfx' | 'screenShake';
  const slider = (id: NumberKey, label: string): HTMLElement => {
    const value = h('span', 'value', '');
    const fill = h('i', 'fill');
    const track = h('span', 'trough', fill, h('i', 'notches'));
    const row = focusable(h('div', 'setting slider', h('span', 'label', label), track, value));
    row.setAttribute('role', 'slider');
    row.setAttribute('aria-label', label);
    const set = (next: number): void => {
      const rounded = Math.round(Math.max(0, Math.min(1, next)) * 20) / 20;
      if (rounded === ctx.settings[id]) return;
      save({ [id]: rounded });
      ctx.sound('hover');
    };
    setAdjust(row, (step) => set(ctx.settings[id] + step * 0.1));
    const drag = (event: PointerEvent): void => {
      const box = track.getBoundingClientRect();
      set((event.clientX - box.left) / box.width);
    };
    track.addEventListener('pointerdown', (event) => {
      track.setPointerCapture(event.pointerId);
      drag(event);
    });
    track.addEventListener('pointermove', (event) => {
      if (track.hasPointerCapture(event.pointerId)) drag(event);
    });
    refreshers.push(() => {
      const v = ctx.settings[id];
      fill.style.transform = `scaleX(${v})`;
      value.textContent = `${Math.round(v * 100)}`;
      row.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    });
    return row;
  };

  type FlagKey = 'damageNumbers' | 'reducedFlashing' | 'autoFire' | 'showStats' | 'shareStats';
  const toggle = (id: FlagKey, label: string, hint?: string): HTMLElement => {
    const row = focusable(h('div', `setting toggle${id === 'autoFire' ? ' not-touch' : ''}`, h('span', 'label', label, hint && h('small', '', hint)), h('span', 'switch', h('i'))));
    row.setAttribute('role', 'switch');
    const flip = (): void => save({ [id]: !ctx.settings[id] });
    ctx.wire(row, flip);
    setAdjust(row, () => {
      ctx.sound('click');
      flip();
    });
    refreshers.push(() => row.setAttribute('aria-checked', String(ctx.settings[id])));
    return row;
  };

  const levels: Array<Settings['quality']> = ['auto', 'low', 'medium', 'high'];
  const options = levels.map((level) => {
    const option = h('button', '', level);
    option.type = 'button';
    option.tabIndex = -1;
    ctx.wire(option, () => save({ quality: level }));
    return option;
  });
  const quality = focusable(h('div', 'setting choice', h('span', 'label', 'Detail', h('small', '', SETTING_HINTS.quality)), h('span', 'options', ...options)));
  setAdjust(quality, (step) => {
    const next = levels[levels.indexOf(ctx.settings.quality) + step];
    if (!next) return;
    ctx.sound('click');
    save({ quality: next });
  });
  refreshers.push(() => options.forEach((o, i) => o.classList.toggle('is-on', levels[i] === ctx.settings.quality)));

  const el = modal(
    'Settings', 'settings',
    h(
      'div', 'settings-columns',
      h('div', '', h('h3', '', 'Sound'), slider('master', 'Everything'), slider('music', 'Music'), slider('sfx', 'Effects'),
        h('h3', 'not-touch', 'Play'), toggle('autoFire', 'Auto attack', SETTING_HINTS.autoFire),
        h('h3', '', 'Privacy'), toggle('shareStats', 'Share play statistics', SETTING_HINTS.shareStats)),
      h('div', '', h('h3', '', 'Picture'), quality, slider('screenShake', 'Screen shake'), toggle('damageNumbers', 'Damage numbers'),
        toggle('reducedFlashing', 'Reduced flashing', SETTING_HINTS.reducedFlashing), toggle('showStats', 'Performance readout', SETTING_HINTS.showStats))
    ),
    closeRow(ctx)
  );
  return { el, refresh: () => refreshers.forEach((refresh) => refresh()) };
}

/* ---------- How to play ---------- */

export function createHowto(ctx: Ctx): Overlay {
  const row = (control: Control, what: string, [other, touch] = ['', '']): HTMLElement => h('li', '', key(control), h(
    'span', '', what, other && h('span', 'not-touch', `. ${other}`), touch && h('span', 'on-touch', `, ${touch}`)
  ));
  const step = (title: string, text: string): HTMLElement => h('li', '', gem(), h('div', '', h('strong', '', title), h('p', '', text)));
  const el = modal(
    'How to play', 'howto',
    h(
      'div', 'howto-columns',
      h('ul', 'keys', row('move', 'Move'), row('aim', 'Aim'),
        row('primary', 'Attack', ['Hold it down', 'at whatever is near']), row('secondary', 'Class ability', ['', 'drag to aim']),
        row('dash', 'Dash through attacks'), row('ultimate', 'Ultimate, once charged', ['', 'drag to aim']), row('ping', 'Point at something'),
        row('build', 'Your build'), row('pause', 'Pause')),
      h('ol', 'steps',
        step('Absorb three shards', 'Follow the arrows and stand in the ring until the shard is empty. Enemies in the ring slow it down.'),
        step('Pick what you become', 'Levels and shards offer three cards. Take one. They stack.'),
        step('Put down the boss', 'It wakes after the third shard, or when the clock runs out.'),
        step('Leave through the rift', 'It waits a while for everyone still standing. Three stages, then home.'),
        step('Do not leave friends lying about', 'Stand next to a downed friend to get them up. Alone, you get one second wind.'))
    ),
    h('p', 'dim not-touch', 'No mouse? J, K and L attack, and your aim finds the nearest enemy.'),
    closeRow(ctx, 'Got it')
  );
  return { el, refresh: () => {} };
}

/* ---------- What's new ---------- */

export function createNews(ctx: Ctx): Overlay {
  // Lines take focus so that a keyboard or controller can walk down the list, which scrolls.
  const lines: HTMLElement[] = [];
  const line = (text: string): HTMLElement => {
    const li = focusable(h('li', '', gem(), h('span', '', text)));
    lines.push(li);
    return li;
  };
  const list = h('div', 'news-list', ...NEWS.map((day) => h('section', '', h('h3', '', newsDate(day.date)), h('ul', '', ...day.changes.map(line)))));
  const el = modal('What\'s new', 'news', list, closeRow(ctx));
  return {
    el,
    refresh() {
      const unread = unreadNews(ctx.profile.runs > 0);
      lines.forEach((li, i) => li.classList.toggle('is-new', i < unread));
      markNewsRead();
      list.scrollTop = 0;
    }
  };
}

/* ---------- Full screen on phones whose browser will not give it up ---------- */

export function createHomescreen(ctx: Ctx): Overlay {
  const step = (title: string, text: string): HTMLElement => h('li', '', gem(), h('div', '', h('strong', '', title), h('p', '', text)));
  const el = modal(
    'Full screen', 'homescreen',
    h('p', 'dim', 'This browser keeps its bars on screen. An icon on your home screen opens the game without them.'),
    h('ol', 'steps',
      step('Open this page in Safari', 'Links tapped inside a chat app open in a smaller browser.'),
      step('Tap Share, then Add to Home Screen', 'Share may be hiding behind the three dots.'),
      step('Play from the new icon', 'It starts with its own name and stardust. Join friends with their room code.')),
    closeRow(ctx, 'Got it')
  );
  return { el, refresh: () => {} };
}

/* ---------- Pause and leave ---------- */

export function createPause(ctx: Ctx): Overlay {
  const note = h('p', 'dim', '');
  const resume = ctx.button('Resume', () => ctx.back(), 'primary big');
  resume.dataset.first = '';
  const el = modal(
    'Paused', 'pause', note, resume,
    ctx.button('Your build', () => ctx.open('build'), 'big'), ctx.button('Settings', () => ctx.open('settings'), 'big'),
    ctx.button('How to play', () => ctx.open('howto'), 'big'), ctx.button('Leave the run', () => ctx.open('leave'), 'big')
  );
  const title = el.querySelector('.strap');
  return {
    el,
    refresh() {
      if (title) title.textContent = ctx.room?.solo ? 'Paused' : 'Menu';
      note.textContent = ctx.room?.solo ? 'The crows are holding their breath.' : 'The night does not pause for friends.';
    }
  };
}

export function createLeave(ctx: Ctx): Overlay {
  const text = h('p', '', '');
  const stay = ctx.button('Stay', () => ctx.back(), 'primary big', 'back');
  stay.dataset.first = '';
  // Abandoning pays out the stardust so far. From the host it ends the run for the whole room.
  const abandon = ctx.button('Leave', () => ctx.actions.send({ type: 'abandon' }), 'big');
  const slipOut = ctx.button('Slip out', () => ctx.actions.leave(), 'big');
  const endAll = ctx.button('End it', () => ctx.actions.send({ type: 'abandon' }), 'big');
  const el = modal('Leave the run?', 'leave', text, h('div', 'pair', stay, abandon, slipOut, endAll));
  return {
    el,
    refresh() {
      const hosting = ctx.isHost && !ctx.room?.solo;
      abandon.hidden = hosting;
      slipOut.hidden = endAll.hidden = !hosting;
      text.textContent = ctx.room?.solo
        ? 'The run ends here. You keep the stardust you found.'
        : hosting
          ? 'Slip out and a friend takes over as host. Or end the night for everybody.'
          : 'Back to the lobby with your stardust. Your friends carry on, and will bring it up later.';
    }
  };
}

/* ---------- The Silo ---------- */

export function createSilo(ctx: Ctx): Overlay {
  const dust = h('span', 'dust', '');
  const tabs = whoTabs(ctx, () => refresh());
  const items = META_IDS.map((id) => {
    const def = META_UPGRADES[id];
    const pips = h('span', 'pips', ...def.costs.map(() => h('i')));
    const cost = h('span', 'cost', '');
    const item = focusable(h('button', 'silo-item panel', ctx.icon(id, 3.6), h('span', 'silo-text', h('strong', '', def.name), h('span', '', def.description), pips), cost));
    item.type = 'button';
    ctx.wire(item, () => ctx.actions.send({ type: 'buy-meta', id }, ctx.viewed?.id), 'buy');
    return {
      item,
      refresh() {
        const { ranks, stardust } = ctx.profileOf(ctx.viewed?.id ?? 0);
        const rank = ranks[id] ?? 0;
        const price = def.costs[rank];
        [...pips.children].forEach((pip, i) => pip.classList.toggle('is-on', i < rank));
        cost.replaceChildren(...(price === undefined ? ['Full'] : [gem(), String(price)]));
        item.classList.toggle('is-full', price === undefined);
        item.classList.toggle('is-poor', price !== undefined && price > stardust);
        setDisabled(item, price === undefined || price > stardust);
      }
    };
  });
  items[0].item.dataset.first = '';
  const el = modal(
    'The Silo', 'silo', tabs.el, h('div', 'silo-head', h('p', '', 'Stardust in, better animals out. Kept between runs.'), dust),
    h('div', 'silo-grid', ...items.map((i) => i.item)), closeRow(ctx)
  );
  function refresh(): void {
    tabs.refresh();
    dust.replaceChildren(gem(), String(ctx.profileOf(ctx.viewed?.id ?? 0).stardust));
    for (const i of items) i.refresh();
  }
  return { el, refresh };
}

/* ---------- Build overview ---------- */

export function createBuild(ctx: Ctx): Overlay {
  const body = h('div', 'build-body');
  const tabs = whoTabs(ctx, () => refresh());
  const el = modal('Your build', 'build', tabs.el, body, closeRow(ctx, 'Back to it'));
  function refresh(): void {
    const me = ctx.viewed;
    if (!me) return;
    tabs.refresh();
    const def = CLASSES[me.classId];
    const stacks = stacksOf(me.build);
    el.dataset.gem = me.classId;

    const branches = def.branches.map((b) => {
      const next = b.nodes.findIndex((node) => !stacks.has(node.id));
      return h('section', 'tree', h('h3', '', b.name), h('p', 'dim', b.blurb), h('ol', '', ...b.nodes.map((node, i) => h(
        'li', `${stacks.has(node.id) ? 'is-taken' : i === next ? 'is-next' : 'is-locked'}${node.tier === 5 ? ' is-capstone' : ''}`,
        h('span', 'node', ctx.icon(node.id, 2.5)), h('div', '', h('strong', '', node.name), h('p', '', node.description))
      ))));
    });

    const mutations = [...stacks].filter(([id]) => MUTATIONS[id]);
    const list = mutations.length === 0
      ? h('p', 'dim', 'No mutations yet. You are suspiciously normal.')
      : h('ul', 'mutations', ...mutations.map(([id, n]) => {
        const item = h('li', `rarity-${MUTATIONS[id].rarity}`, ctx.icon(id, 1.7), h('span', '', MUTATIONS[id].name), h('b', '', n > 1 ? `×${n}` : ''));
        item.title = MUTATIONS[id].description;
        return item;
      }));
    const stats = h('dl', 'stat-list', ...statLines(me.classId, me.build, ctx.profileOf(me.id)).flatMap(([name, value]) => [h('dt', '', name), h('dd', '', value)]));
    body.replaceChildren(
      h('div', 'trees', ...branches),
      h('aside', 'build-side', h('h3', '', 'Mutations'), list, h('h3', '', 'Totals'), stats)
    );
  }
  return { el, refresh };
}
