import { CLASSES, CLASS_IDS, MAX_NIGHT, MAX_PLAYERS } from '@starbuds/shared';
import type { ClassId, RoomPlayer } from '@starbuds/shared';

import { setDisabled } from './ctx';
import type { Ctx } from './ctx';
import { bind, bindClass, bindShow, bindText, gem, h } from './dom';
import { focusable, setAdjust } from './nav';
import { COUCH_LINES, NIGHT_LINES } from './words';

export interface LobbyScreen {
  el: HTMLElement;
  refresh(): void;
  /** Ready up (and start, if this player may) as soon as the lobby allows it. Used by "Play again" and "Play now". */
  startWhenPossible(on?: boolean): void;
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
  const showDetail = bind((id: ClassId) => {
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
  const silo = ctx.button([h('span', '', 'The Silo'), dust], () => ctx.open('silo'), 'silo-button');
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
  const couchButton = ctx.button(couchLabel, () => ctx.actions.guest(ctx.guest === 'none'));
  const couchName = focusable(h('input', ''));
  Object.assign(couchName, { type: 'text', maxLength: 16, spellcheck: false, autocomplete: 'off', placeholder: 'Player 2' });
  couchName.addEventListener('keydown', (event) => event.stopPropagation());
  couchName.addEventListener('input', () => ctx.actions.nameGuest(couchName.value));
  const couchField = h('label', 'field', h('span', '', 'Player 2 is called'), couchName);
  const couchSiloDust = h('span', 'dust', '');
  const couchSilo = ctx.button([h('span', '', 'Their Silo'), couchSiloDust], () => ctx.open('silo', ctx.guestId), 'silo-button');
  const couchBox = h('div', 'side-box panel couch-box', couchField, couchLine, couchSilo, couchButton);
  /** Straight to the name as soon as somebody is asked for, with whoever played last filled in. */
  const askName = bind((asking: boolean) => {
    couchField.hidden = !asking;
    if (!asking) return;
    couchName.value = ctx.guestName;
    couchName.focus();
    couchName.select();
  });

  const el = h(
    'section', 'screen lobby',
    h('header', 'lobby-top', heading, codeBox, h('div', 'lobby-links', howto, settings, leave)),
    h('div', 'lobby-classes', ...cards.map((c) => c.el)),
    detail,
    h('aside', 'lobby-side', partyBox, couchBox, recordBox, tie, nightBox, silo, go)
  );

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

  function detailOf(id: ClassId): Node[] {
    const def = CLASSES[id];
    const ability = (slot: 'primary' | 'secondary' | 'ultimate'): HTMLElement => h(
      'li', '', ctx.icon(`${id}.${slot}`, 2.6), h('div', '', h('strong', '', def[slot].name), h('p', '', def[slot].description))
    );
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
    const state = !p.connected ? p.isHost ? 'Host, away' : 'Away' : p.build.length > 0 || (p.isHost && p.ready && p.id !== ctx.localId) ? 'Out there' : p.isHost ? 'Host' : p.ready ? 'Ready' : 'Choosing';
    const row = h(
      'li', p.ready || p.isHost ? 'is-ready' : '', ctx.portrait(p.classId, 2.6),
      h('div', '', h('strong', 'who', p.name), h('span', 'dim', CLASSES[p.classId].hero)),
      h('span', 'state', p.couch && p.connected ? p.couch === ctx.localId ? 'Here' : 'Same screen' : state)
    );
    row.dataset.gem = p.classId;
    row.classList.toggle('is-gone', !p.connected);
    return row;
  }

  function refresh(): void {
    const { room, me, profile } = ctx;
    if (!room) return;
    setHeading(room.solo && ctx.alone ? 'Who woke up?' : 'Who else woke up?');
    showCode(!room.solo);
    setCode(room.code);
    partyBox.hidden = room.solo;
    recordBox.hidden = !room.solo || ctx.guest !== 'none';
    couchBox.hidden = ctx.guest === 'none' && room.players.length >= (room.solo ? 2 : MAX_PLAYERS);
    couchBox.classList.toggle('is-online', !room.solo);
    tie.hidden = room.solo;
    setTie(room.together ? 'All on one screen' : 'Everyone roams free');
    tie.title = room.together ? 'You all share one view, and its edge stops you.' : 'Friends on other computers go where they like.';
    setDisabled(tie, !ctx.isHost);
    couchBox.classList.toggle('is-idle', ctx.guest === 'none');
    askName(ctx.guest === 'waiting');
    setCouchLine(COUCH_LINES[ctx.guest]);
    // Online the column is full, and The Silo has a tab for each of them anyway.
    couchSilo.hidden = !ctx.guestPlayer || !room.solo;
    couchSiloDust.replaceChildren(gem(), String(ctx.guestProfile.stardust));
    setCouchLabel(ctx.guest === 'none' ? 'Add player 2 here' : ctx.guest === 'waiting' ? 'Never mind' : `Remove ${ctx.guestPlayer?.name ?? 'player 2'}`);

    for (const card of cards) {
      card.mine(me?.classId === card.id);
      card.pickers.replaceChildren(...room.players
        .filter((p) => p.classId === card.id && p.id !== ctx.localId).map((p) => h('span', 'who', p.name)));
    }
    if (me && !el.contains(document.activeElement?.closest('.class-card') ?? null)) showDetail(me.classId);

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

  return { el, refresh, startWhenPossible: (on = true) => void (wantStart = on) };
}
