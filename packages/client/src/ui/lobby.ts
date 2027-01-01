import { CLASSES, CLASS_IDS, MAX_NIGHT, MAX_PLAYERS } from '@starbuds/shared';
import type { ClassId, RoomPlayer } from '@starbuds/shared';

import { key } from './controls';
import { setDisabled } from './ctx';
import type { Ctx } from './ctx';
import { bind, bindClass, bindShow, bindText, gem, h } from './dom';
import { focusable, setAdjust } from './nav';
import type { Direction } from './nav';
import { ASK_LINE, ASK_LINE_PAD, NIGHT_LINES } from './words';

export interface LobbyScreen {
  el: HTMLElement;
  refresh(): void;
  /** Ready up (and start, if this player may) as soon as the lobby allows it. Used by "Play again" and "Play now". */
  startWhenPossible(on?: boolean): void;
  /** With others at this computer, left and right change the host's animal at once, as they do for the guests. True if handled. */
  steer(dir: Direction): boolean;
  /** Coming back to the cards lands on the host's own animal, whichever card was nearest. */
  settle(): void;
}

export function createLobby(ctx: Ctx): LobbyScreen {
  let wantStart = false;
  const heading = h('h1', '', '');
  const setHeading = bindText(heading);

  /* Room code */
  const codeText = h('strong', 'code', '');
  const setCode = bindText(codeText);
  const copyLabel = h('span', '', 'Copy invite link');
  const copy = ctx.button(copyLabel, () => void copyInvite());
  const codeBox = h('div', 'room-code panel', h('div', '', h('span', 'dim', 'Room code'), codeText), copy);
  const showCode = bindShow(codeBox);
  const leave = ctx.button('Leave', () => ctx.actions.leave(), 'quiet', 'back');

  /* Classes */
  const cards = CLASS_IDS.map((id) => classCard(id));
  // All four sit in the same cell and one shows, so the panel is always as tall as the longest and nothing jumps.
  const pages = CLASS_IDS.map((id) => ({ id, el: h('div', 'detail-page', ...detailOf(id)) }));
  const detail = h('div', 'class-detail panel', ...pages.map((p) => p.el));
  /* With others here, an equal part of the panel each: who they are playing and what it does. The skill trees wait for the run. */
  const parts = Array.from({ length: MAX_PLAYERS }, (_, i) => {
    const name = h('strong', 'who', '');
    const heroes = CLASS_IDS.map((id) => ({ id, el: h('div', 'duo-page', ...duoPage(id)) }));
    const part = h('div', 'duo-half', h('p', 'duo-who', seat(i + 1), name), h('div', 'duo-pages', ...heroes.map((p) => p.el)));
    const setName = bindText(name);
    const setHero = bind((id: ClassId) => {
      for (const p of heroes) p.el.classList.toggle('is-shown', p.id === id);
      part.dataset.gem = id;
    });
    return { el: part, setName, setHero };
  });
  const duo = h('div', 'class-detail class-duo panel', ...parts.map((x) => x.el));
  const showDetail = bind((id: ClassId) => {
    parts[0].setHero(id);
    for (const p of pages) p.el.classList.toggle('is-shown', p.id === id);
    detail.dataset.gem = id;
  });

  /* Party */
  const party = h('ul', 'party');
  const waiting = h('p', 'dim', '');
  const partyBox = h('section', 'panel side-box party-box', h('h2', '', 'Party'), party, waiting);
  const record = h('div', 'record');
  const recordBox = h('section', 'panel side-box record-box', h('h2', '', 'On the barn wall'), record);

  /* Night */
  const nightName = h('strong', '', '');
  const nightLine = h('p', '', '');
  const nightBox = focusable(h('div', 'night panel side-box', h('i', 'step prev'), h('div', '', nightName, nightLine), h('i', 'step next')));
  nightBox.setAttribute('role', 'slider');
  nightBox.setAttribute('aria-label', 'Night');
  const changeNight = (step: number): void => {
    const room = ctx.room;
    if (!room) return;
    const next = room.night + step;
    if (!ctx.isHost || next < 1 || next > Math.min(MAX_NIGHT, ctx.profile.nightUnlocked)) {
      ctx.sound('error');
      return;
    }
    ctx.sound('click');
    ctx.actions.send({ type: 'set-night', night: next });
  };
  setAdjust(nightBox, changeNight);
  nightBox.querySelector('.prev')?.addEventListener('click', () => changeNight(-1));
  nightBox.querySelector('.next')?.addEventListener('click', () => changeNight(1));

  const tieLabel = h('span', '', '');
  const setTie = bindText(tieLabel);
  const tie = ctx.button(tieLabel, () => ctx.actions.send({ type: 'set-together', together: ctx.room?.together !== true }), 'tie');

  const dust = h('span', 'dust', '');
  const siloName = h('span', '', '');
  const setSilo = bindText(siloName);
  const silo = ctx.button([siloName, dust], () => ctx.open('silo'), 'silo-button');
  const goLabel = h('span', '', '');
  const setGo = bindText(goLabel);
  const go = ctx.button(goLabel, onGo, 'primary big go', null);
  go.dataset.first = '';
  const settings = ctx.button('Settings', () => ctx.open('settings'), 'quiet');
  const howto = ctx.button('How to play', () => ctx.open('howto'), 'quiet');

  const couchLine = h('p', '', '');
  const setCouchLine = bindText(couchLine);
  const couchLabel = h('span', '', '');
  const setCouchLabel = bindText(couchLabel);
  const couchButton = ctx.button(couchLabel, () => ctx.actions.askGuest(ctx.asking === null));
  const couchName = focusable(h('input', ''));
  Object.assign(couchName, { type: 'text', maxLength: 16, spellcheck: false, autocomplete: 'off' });
  couchName.addEventListener('keydown', (event) => event.stopPropagation());
  couchName.addEventListener('input', () => ctx.actions.nameGuest(couchName.value));
  const couchFieldLabel = h('span', '', '');
  const couchField = h('label', 'field', couchFieldLabel, couchName);
  /** One for each seat a guest can have. They outlive the rows they are in, so that whoever is on one stays there. */
  const removers = parts.slice(1).map((_, i) => ctx.button('Remove', () => ctx.actions.removeGuest(ctx.guests[i]?.id ?? 0), 'quiet remove', 'back'));
  const couchRows = h('ul', 'couch-rows');
  const couchSiloName = h('span', '', '');
  const setCouchSilo = bindText(couchSiloName);
  const couchSiloDust = h('span', 'dust', '');
  const couchSilo = ctx.button([couchSiloName, couchSiloDust], () => ctx.open('silo', ctx.guests[0]?.id), 'silo-button');
  const couchBox = h('div', 'side-box panel couch-box', couchField, couchRows, couchLine, couchSilo, couchButton);
  /** Straight to the name as soon as somebody is asked for, with whoever sat here last filled in. */
  const askName = bind((asking: boolean) => {
    const typing = !couchField.hidden && couchBox.contains(document.activeElement);
    couchField.hidden = !asking;
    if (!asking) {
      // Back to choosing, now that somebody has sat down.
      if (typing && ctx.guests.length > 0) myCard()?.focus({ preventScroll: true });
      return;
    }
    const n = ctx.guests.length + 2;
    couchFieldLabel.textContent = `Player ${n} is called`;
    couchName.placeholder = `Player ${n}`;
    couchName.value = ctx.asking ?? '';
    couchName.focus();
    couchName.select();
  });

  const el = h(
    'section', 'screen lobby',
    h('header', 'lobby-top', heading, codeBox, h('div', 'lobby-links', howto, settings, leave)),
    h('div', 'lobby-classes', ...cards.map((c) => c.el)),
    detail,
    duo,
    h('aside', 'lobby-side', partyBox, couchBox, recordBox, tie, nightBox, silo, go)
  );

  /** "P1" to "P4", the same mark wherever somebody at this computer is meant. */
  function seat(n: number): HTMLElement {
    return h('b', 'seat', `P${n}`);
  }

  function couchRow(n: number, p: RoomPlayer, ...how: Array<Node | string>): HTMLElement {
    const row = h('li', '', seat(n), h('div', '', h('div', 'couch-name', h('strong', 'who', p.name), n > 1 && removers[n - 2]), how.length > 0 && h('p', 'dim', ...how)));
    row.dataset.gem = p.classId;
    return row;
  }

  function classCard(id: ClassId): { id: ClassId; el: HTMLElement; mine: (on: boolean) => void; pickers: HTMLElement } {
    const def = CLASSES[id];
    const pickers = h('span', 'pickers');
    const card = focusable(h(
      'button', 'class-card panel',
      h('span', 'class-stage', ctx.portrait(id, 11)),
      h('span', 'class-name', def.hero), h('span', 'class-role', gem(), def.title),
      h('span', 'class-skills', ...(['primary', 'secondary', 'ultimate'] as const).map((a) => ctx.icon(`${id}.${a}`, 2.4))),
      pickers
    ));
    card.type = 'button';
    card.dataset.gem = id;
    card.setAttribute('aria-label', `${def.hero}, ${def.title}`);
    ctx.wire(card, () => ctx.actions.send({ type: 'pick-class', classId: id }));
    card.addEventListener('focus', () => showDetail(id));
    card.addEventListener('pointerenter', () => showDetail(id));
    card.addEventListener('pointerleave', () => showDetail(ctx.me?.classId ?? id));
    card.addEventListener('blur', () => showDetail(ctx.me?.classId ?? id));
    return { id, el: card, mine: bindClass(card, 'is-mine'), pickers };
  }

  function abilityRow(id: ClassId, slot: 'primary' | 'secondary' | 'ultimate' | 'dash'): HTMLElement {
    const { name, description } = CLASSES[id][slot];
    return h('li', '', ctx.icon(`${id}.${slot}`, 2.6), h('div', '', h('strong', '', name), h('p', '', description)));
  }

  function duoPage(id: ClassId): Node[] {
    const def = CLASSES[id];
    return [
      h('p', 'duo-hero', h('strong', '', def.hero), h('span', 'class-role', gem(), def.title)),
      h('ul', 'abilities', ...(['primary', 'secondary', 'ultimate', 'dash'] as const).map((slot) => abilityRow(id, slot)))
    ];
  }

  function detailOf(id: ClassId): Node[] {
    const def = CLASSES[id];
    const ability = (slot: 'primary' | 'secondary' | 'ultimate'): HTMLElement => abilityRow(id, slot);
    // Shows the dash until the mouse rests on a branch node.
    const note = h('div', 'branch-note');
    const describe = (icon: string, name: string, text: string): void =>
      note.replaceChildren(ctx.icon(icon, 2.6), h('div', '', h('strong', '', name), h('p', '', text)));
    const showDash = (): void => describe(`${id}.dash`, def.dash.name, def.dash.description);
    showDash();
    const branches = def.branches.map((b) => h(
      'div', 'branch', h('strong', '', b.name), h('p', '', b.blurb),
      h('div', 'branch-nodes', ...b.nodes.map((node) => {
        const icon = h('span', 'node', ctx.icon(node.id, 1.75));
        icon.addEventListener('pointerenter', () => describe(node.id, node.name, node.description));
        icon.addEventListener('pointerleave', showDash);
        return icon;
      })), h('p', 'branch-end', `Ends in ${b.nodes[4].name}`)
    ));
    return [
      h('div', 'detail-left', h('p', 'detail-blurb', def.blurb), h('ul', 'abilities', ability('primary'), ability('secondary'), ability('ultimate'))),
      h('div', 'detail-right', h('div', 'branches', ...branches), note)
    ];
  }

  async function copyInvite(): Promise<void> {
    const url = `${location.origin}${location.pathname}?room=${ctx.room?.code ?? ''}`;
    let copied = true;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      copied = false;
    }
    copyLabel.textContent = copied ? 'Copied. Send it.' : url;
    setTimeout(() => (copyLabel.textContent = 'Copy invite link'), copied ? 1800 : 8000);
  }

  /** As soon as somebody joins, the host's left and right choose an animal too. */
  const setCouch = bind((on: boolean) => {
    el.classList.toggle('is-couch', on);
    if (on && !el.hidden && !document.querySelector('.modal:not([hidden])')) myCard()?.focus({ preventScroll: true });
  });

  /** Friends are already out there. The host is only ever marked ready while in a run; see sim/room.ts. */
  const underway = (): boolean => (ctx.room?.players ?? []).some((p) => p.id !== ctx.localId && p.couch !== ctx.localId && (p.build.length > 0 || (p.isHost && p.ready)));
  const othersReady = (): boolean => ctx.room?.solo === true || (ctx.room?.players ?? []).every((p) => p.id === ctx.localId || p.couch === ctx.localId || p.ready || !p.connected);

  function onGo(): void {
    const { room, me } = ctx;
    if (!room || !me) return;
    if (underway()) {
      ctx.sound('start');
      ctx.actions.send(ctx.isHost ? { type: 'start' } : { type: 'ready', ready: true });
    } else if (ctx.isHost) {
      if (!othersReady()) {
        ctx.sound('error');
        return;
      }
      ctx.sound('start');
      ctx.actions.send({ type: 'start' });
    } else {
      ctx.sound('ready');
      ctx.actions.send({ type: 'ready', ready: !me.ready });
    }
  }

  function partyRow(p: RoomPlayer): HTMLElement {
    const guest = ctx.guests.findIndex((g) => g.id === p.id);
    const state = !p.connected ? p.isHost ? 'Host, away' : 'Away' : p.build.length > 0 || (p.isHost && p.ready && p.id !== ctx.localId) ? 'Out there' : p.isHost ? 'Host' : p.ready ? 'Ready' : 'Choosing';
    const row = h(
      'li', p.ready || p.isHost ? 'is-ready' : '', ctx.portrait(p.classId, 2.6),
      h('div', '', h('strong', 'who', p.name), h('span', 'dim', CLASSES[p.classId].hero)),
      guest >= 0 ? removers[guest] : h('span', 'state', p.couch && p.connected ? 'Same screen' : state)
    );
    row.dataset.gem = p.classId;
    row.classList.toggle('is-gone', !p.connected);
    return row;
  }

  function refresh(): void {
    const held = document.activeElement;
    fill();
    // Rebuilding a list lets go of the button somebody was on.
    if (held instanceof HTMLElement && held !== document.body && document.activeElement === document.body && held.isConnected && el.contains(held) && !el.hidden) held.focus({ preventScroll: true });
  }

  function fill(): void {
    const { room, me, profile, guests } = ctx;
    if (!room) return;
    setHeading(room.solo && ctx.alone ? 'Who woke up?' : 'Who else woke up?');
    showCode(!room.solo);
    setCode(room.code);
    partyBox.hidden = room.solo;
    const others = ctx.guestPlayers;
    const shared = me !== undefined && others.length > 0;
    const asking = ctx.asking !== null;
    const full = room.players.length >= MAX_PLAYERS;
    recordBox.hidden = !room.solo || shared || asking;
    // Online the party list above has everybody already.
    const listed = shared && room.solo;
    couchBox.hidden = full && !listed;
    couchBox.classList.toggle('is-online', !room.solo);
    couchBox.classList.toggle('is-idle', !asking && !listed);
    tie.hidden = room.solo;
    setTie(room.together ? 'All on one screen' : 'Everyone roams free');
    tie.title = room.together ? 'You all share one view, and its edge stops you.' : 'Friends on other computers go where they like.';
    setDisabled(tie, !ctx.isHost);
    askName(asking);
    const crowd = others.length > 1;
    const steerWith = (id: number): HTMLElement => key('steer', false, ctx.guest(id)?.device ?? 'pad');
    setCouchLine(asking ? guests.some((g) => g.device === 'keys') ? ASK_LINE_PAD : ASK_LINE : 'Left and right change animal. Up opens the Silo.');
    couchLine.hidden = !asking && !(crowd && listed);
    couchRows.hidden = !listed || asking;
    if (listed) {
      couchRows.replaceChildren(
        couchRow(1, me, ...(crowd ? [] : [key('steer'), ' or a click changes animal.'])),
        ...others.map((p, i) => couchRow(i + 2, p, ...(crowd ? [] : [steerWith(p.id), ' changes animal. Up opens the Silo.'])))
      );
    }
    // Online the column is full, as it is with three here, and The Silo has a tab for each of them anyway.
    couchSilo.hidden = !listed || crowd || asking;
    setCouchSilo(`${others[0]?.name ?? 'Player 2'}'s Silo`);
    setSilo(listed && !crowd ? `${me.name}'s Silo` : 'The Silo');
    couchSiloDust.replaceChildren(gem(), String(guests[0]?.profile.stardust ?? 0));
    couchButton.hidden = full;
    setCouchLabel(asking ? 'Never mind' : `Add player ${guests.length + 2} here`);

    for (const card of cards) {
      card.mine(me?.classId === card.id || others.some((p) => p.classId === card.id));
      card.pickers.replaceChildren(...room.players
        .filter((p) => p.classId === card.id && (shared || p.id !== ctx.localId))
        .map((p) => h('span', 'who', shared && p === me && seat(1), others.includes(p) && seat(others.indexOf(p) + 2), p.name)));
    }
    detail.hidden = shared;
    duo.hidden = !shared;
    duo.dataset.count = String(others.length + 1);
    setCouch(shared);
    if (shared) {
      parts[0].setName(me.name);
      parts.slice(1).forEach((part, i) => {
        const p = others[i];
        part.el.hidden = !p;
        if (!p) return;
        part.setName(p.name);
        part.setHero(p.classId);
      });
      settle();
      if (!cards.some((c) => c.el.matches(':hover'))) showDetail(me.classId);
    } else if (me && !el.contains(document.activeElement?.closest('.class-card') ?? null)) showDetail(me.classId);

    if (room.solo) {
      const levels = CLASS_IDS.map((id) => [id, profile.bestByClass[id] ?? 0] as const);
      record.replaceChildren(
        h('p', '', profile.runs === 0 ? 'Nothing yet. Go and earn a scratch mark.' : `${profile.runs} nights out. ${profile.wins} survived.`),
        h('ul', '', ...levels.filter(([, best]) => best > 0).map(([id, best]) => {
          const li = h('li', '', gem(), h('span', '', CLASSES[id].hero), h('span', 'dim', `Level ${best}`));
          li.dataset.gem = id;
          return li;
        }))
      );
    } else {
      party.replaceChildren(...room.players.map(partyRow));
      const empty = MAX_PLAYERS - room.players.length;
      waiting.textContent = empty === 0 ? 'Full barn.' : `Room for ${empty} more.`;
    }

    nightName.textContent = `Night ${room.night}`;
    nightLine.textContent = NIGHT_LINES[room.night - 1] ?? '';
    nightBox.classList.toggle('is-first', room.night <= 1);
    nightBox.classList.toggle('is-last', room.night >= Math.min(MAX_NIGHT, profile.nightUnlocked));
    nightBox.classList.toggle('is-locked', !ctx.isHost);
    dust.replaceChildren(gem(), String(profile.stardust));

    const late = underway();
    const ok = late || !ctx.isHost || othersReady();
    setGo(late ? 'Join the run' : ctx.isHost ? (ok ? (room.solo ? 'Head out' : 'Start the night') : 'Waiting for the others') : me?.ready ? 'Ready. Wait, no' : 'Ready');
    setDisabled(go, !ok);
    go.classList.toggle('is-on', !late && !ctx.isHost && me?.ready === true);

    if (wantStart && room.phase === 'lobby') {
      wantStart = false;
      // Not from inside this room update: the reply may be another room update.
      if (ctx.isHost ? ok : me?.ready === false) queueMicrotask(onGo);
    }
  }

  const myCard = (): HTMLElement | undefined => cards.find((c) => c.id === ctx.me?.classId)?.el;
  const onCards = (): boolean => cards.some((c) => c.el === document.activeElement);

  function settle(): void {
    if (ctx.guestPlayers.length > 0 && onCards()) myCard()?.focus({ preventScroll: true });
  }

  function steer(dir: Direction): boolean {
    const { me } = ctx;
    if (!me || ctx.guestPlayers.length === 0 || !onCards()) return false;
    if (dir === 'up') return true;
    ctx.sound('click');
    if (dir === 'down') {
      go.focus({ preventScroll: true });
      return true;
    }
    const at = CLASS_IDS.indexOf(me.classId) + (dir === 'right' ? 1 : -1) + CLASS_IDS.length;
    ctx.actions.send({ type: 'pick-class', classId: CLASS_IDS[at % CLASS_IDS.length] });
    return true;
  }

  return { el, refresh, steer, settle, startWhenPossible: (on = true) => void (wantStart = on) };
}
