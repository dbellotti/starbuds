import { CLASSES, CLASS_IDS, MAX_NIGHT, MAX_PLAYERS } from '@starbuds/shared';
import type { ClassId, RoomPlayer } from '@starbuds/shared';

import { withKeys } from './controls';
import { setDisabled } from './ctx';
import type { Ctx } from './ctx';
import { bind, bindClass, bindShow, bindText, gem, h } from './dom';
import { focusable, setAdjust } from './nav';
import type { Direction } from './nav';
import { ASK_KEYS, ASK_PAD, NIGHT_LINES } from './words';

export interface LobbyScreen {
  el: HTMLElement;
  refresh(): void;
  /** Ready up (and start, if this player may) as soon as the lobby allows it. Used by "Play again" and "Play now". */
  startWhenPossible(on?: boolean): void;
  /** On their own seat the first player's left and right change their animal, as they do for the guests. True if handled. */
  steer(dir: Direction): boolean;
  /** Changes the animal of somebody at this computer. */
  turn(player: RoomPlayer, step: number): void;
}

/** One of the four places in a game with others. Somebody sits in it, or it says how to fill it. */
interface Seat {
  el: HTMLElement;
  stage: HTMLElement;
  free: HTMLElement;
  show(p: RoomPlayer | undefined): void;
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
  const tieHow = h('small', '', '');
  const setTieHow = bindText(tieHow);
  const tie = ctx.button([tieLabel, tieHow], () => ctx.actions.send({ type: 'set-together', together: ctx.room?.together !== true }), 'tie');

  const dust = h('span', 'dust', '');
  const siloName = h('span', '', 'The Silo');
  const silo = ctx.button([siloName, dust], () => ctx.open('silo'), 'silo-button');
  const goLabel = h('span', '', '');
  const setGo = bindText(goLabel);
  const go = ctx.button(goLabel, onGo, 'primary big go', null);
  go.dataset.first = '';
  const settings = ctx.button('Settings', () => ctx.open('settings'), 'quiet');
  const howto = ctx.button('How to play', () => ctx.open('howto'), 'quiet');

  /* Somebody else at this computer: the button, then what to do with the controller. */
  const alsoHere = ctx.button('Add a player here', () => ctx.actions.askGuest(true), 'add-here');
  const addHere = ctx.button('Add a player here', () => ctx.actions.askGuest(true));
  const orOnline = h('p', '', 'Or send a friend the invite link.');
  const here = h('div', 'seat-here', addHere);
  const askField = h('span', '', '');
  const askName = focusable(h('input', ''));
  Object.assign(askName, { type: 'text', maxLength: 16, spellcheck: false, autocomplete: 'off' });
  askName.addEventListener('keydown', (event) => event.stopPropagation());
  askName.addEventListener('input', () => ctx.actions.nameGuest(askName.value));
  const askHow = h('p', '', '');
  const ask = h('div', 'seat-ask', h('label', 'field', askField, askName), askHow, ctx.button('Never mind', () => ctx.actions.askGuest(false), 'quiet', 'back'));
  /** Straight to the name as soon as somebody is asked for, with whoever sat here last filled in. */
  const setAsking = bind((on: boolean) => {
    const typing = ask.contains(document.activeElement);
    ask.hidden = !on;
    here.hidden = on;
    if (!on) {
      // Back to choosing, now that somebody has sat down.
      if (typing) seats[0].stage.focus({ preventScroll: true });
      return;
    }
    const n = ctx.guests.length + 2;
    askField.textContent = 'Their name';
    askName.placeholder = `Player ${n}`;
    askName.value = ctx.asking ?? '';
    askHow.replaceChildren(...withKeys(ctx.guests.some((g) => g.device === 'keys') ? ASK_PAD : ASK_KEYS, 'pad'));
    askName.focus();
    askName.select();
  });
  ask.hidden = true;
  const seats = Array.from({ length: MAX_PLAYERS }, (_, i) => createSeat(i));
  const crew = h('div', 'crew', ...seats.map((x) => x.el));

  const el = h(
    'section', 'screen lobby',
    h('header', 'lobby-top', heading, codeBox, h('div', 'lobby-links', howto, settings, leave)),
    h('div', 'lobby-classes', ...cards.map((c) => c.el)),
    detail,
    crew,
    h('aside', 'lobby-side', recordBox, alsoHere, nightBox, tie, silo, go)
  );
  const classes = el.querySelector<HTMLElement>('.lobby-classes') as HTMLElement;

  /** Everybody at this computer first, in the order of their corners in a run; then friends elsewhere. */
  function seated(): RoomPlayer[] {
    const { me, guestPlayers, room } = ctx;
    const local = me ? [me, ...guestPlayers] : [];
    return [...local, ...(room?.players ?? []).filter((p) => !local.includes(p))];
  }
  const isHere = (p: RoomPlayer): boolean => p.id === ctx.localId || ctx.guest(p.id) !== undefined;

  function turn(p: RoomPlayer, step: number): void {
    ctx.sound('click');
    const at = CLASS_IDS.indexOf(p.classId) + step + CLASS_IDS.length;
    ctx.actions.send({ type: 'pick-class', classId: CLASS_IDS[at % CLASS_IDS.length] }, p.id);
  }

  function createSeat(i: number): Seat {
    const who = h('strong', 'who', '');
    const state = h('span', 'seat-state', '');
    const where = h('p', 'seat-where', '');
    const tag = h('b', 'seat', `P${i + 1}`);
    const art = h('div', 'seat-art');
    const change = (step: number): void => {
      const p = seated()[i];
      if (p && isHere(p)) turn(p, step);
    };
    const stage = h('div', 'seat-stage', h('i', 'step prev'), art, h('i', 'step next'));
    // The sides of the picture count as the arrows, which are small for a thumb.
    stage.addEventListener('click', (event) => {
      const { left, width } = stage.getBoundingClientRect();
      const at = (event.clientX - left) / width;
      // A press from the keyboard or a controller comes from nowhere. Accepting your animal leads to what is left to press.
      if (event.detail === 0) go.focus({ preventScroll: true });
      else if (at < 0.35) change(-1);
      else if (at > 0.65) change(1);
    });
    if (i === 0) {
      focusable(stage).dataset.first = '';
      stage.setAttribute('role', 'slider');
      stage.setAttribute('aria-label', 'Your animal');
    }
    const hero = h('strong', '', '');
    const role = h('span', 'class-role');
    const how = h('p', 'seat-how');
    const blurb = h('p', 'seat-blurb', '');
    const skills = h('ul', 'abilities');
    const dustHere = h('span', 'dust', '');
    const ownSilo = ctx.button(['The Silo', dustHere], () => ctx.open('silo', seated()[i]?.id), 'silo-button');
    const remove = ctx.button('Remove', () => ctx.actions.removeGuest(seated()[i]?.id ?? 0), 'quiet', 'back');
    const foot = h('div', 'seat-foot', ownSilo, remove);
    const taken = h('div', 'seat-taken', h('header', 'seat-head', tag, who, state), where, stage, h('div', 'seat-hero', hero, role), how, blurb, skills, foot);
    const free = h('div', 'seat-free');
    const box = h('article', 'crew-seat panel', taken, free);
    const setHero = bind((id: ClassId) => {
      const def = CLASSES[id];
      box.dataset.gem = id;
      art.replaceChildren(ctx.portrait(id, 14));
      hero.textContent = def.hero;
      role.replaceChildren(gem(), def.title);
      blurb.textContent = def.blurb;
      skills.replaceChildren(...(['primary', 'secondary', 'ultimate', 'dash'] as const).map((slot) => {
        const row = h('li', '', ctx.icon(`${id}.${slot}`, 2), h('strong', '', def[slot].name));
        row.title = def[slot].description;
        return row;
      }));
    });
    const setHow = bind((id: string) => {
      const device = id === 'me' ? undefined : id === 'keys' ? 'keys' : 'pad';
      how.replaceChildren(...(id === '' ? [] : withKeys('{steer} changes animal', device)));
    });
    return {
      el: box,
      stage,
      free,
      show(p) {
        taken.hidden = !p;
        free.hidden = !!p;
        box.classList.toggle('is-free', !p);
        box.classList.toggle('is-ready', p !== undefined && p.connected && (p.ready || p.isHost));
        box.classList.toggle('is-gone', p !== undefined && !p.connected);
        if (!p) {
          delete box.dataset.gem;
          return;
        }
        box.dataset.gem = p.classId;
        const own = isHere(p);
        const device = ctx.guest(p.id)?.device;
        const owner = p.couch ? ctx.room?.players.find((x) => x.id === p.couch) : undefined;
        who.textContent = p.name;
        tag.hidden = !own;
        state.textContent = stateOf(p);
        where.textContent = own ? device === 'keys' ? 'This computer, arrow keys' : device === 'pad' ? 'This computer, controller' : 'This computer' : owner ? `Online, beside ${owner.name}` : 'Online';
        stage.classList.toggle('is-theirs', !own);
        foot.hidden = !own;
        remove.hidden = p.id === ctx.localId;
        dustHere.replaceChildren(gem(), String(ctx.profileOf(p.id).stardust));
        setHero(p.classId);
        setHow(own ? p.id === ctx.localId ? 'me' : device ?? 'pad' : '');
      }
    };
  }

  function stateOf(p: RoomPlayer): string {
    if (!p.connected) return 'Away';
    if (p.build.length > 0 || (p.isHost && p.ready && p.id !== ctx.localId)) return 'Out there';
    if (p.isHost) return 'Host';
    // Guests come along with whoever's computer it is.
    return p.ready ? 'Ready' : ctx.isHost && isHere(p) ? '' : 'Choosing';
  }

  function classCard(id: ClassId): { id: ClassId; el: HTMLElement; mine: (on: boolean) => void } {
    const def = CLASSES[id];
    const card = focusable(h(
      'button', 'class-card panel',
      h('span', 'class-stage', ctx.portrait(id, 11)),
      h('span', 'class-name', def.hero), h('span', 'class-role', gem(), def.title),
      h('span', 'class-skills', ...(['primary', 'secondary', 'ultimate'] as const).map((a) => ctx.icon(`${id}.${a}`, 2.4)))
    ));
    card.type = 'button';
    card.dataset.gem = id;
    card.setAttribute('aria-label', `${def.hero}, ${def.title}`);
    ctx.wire(card, () => ctx.actions.send({ type: 'pick-class', classId: id }));
    card.addEventListener('focus', () => showDetail(id));
    card.addEventListener('pointerenter', () => showDetail(id));
    card.addEventListener('pointerleave', () => showDetail(ctx.me?.classId ?? id));
    card.addEventListener('blur', () => showDetail(ctx.me?.classId ?? id));
    return { id, el: card, mine: bindClass(card, 'is-mine') };
  }

  function abilityRow(id: ClassId, slot: 'primary' | 'secondary' | 'ultimate' | 'dash'): HTMLElement {
    const { name, description } = CLASSES[id][slot];
    return h('li', '', ctx.icon(`${id}.${slot}`, 2.6), h('div', '', h('strong', '', name), h('p', '', description)));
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

  /** With others the seats take over from the big cards, and the first thing to do is choose your animal. */
  const setCrew = bind((on: boolean) => {
    el.classList.toggle('is-crew', on);
    crew.hidden = !on;
    classes.hidden = detail.hidden = silo.hidden = alsoHere.hidden = on;
    if (on && !el.hidden && !document.querySelector('.modal:not([hidden])')) seats[0].stage.focus({ preventScroll: true });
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

  function refresh(): void {
    const { room, me, profile } = ctx;
    if (!room) return;
    const asking = ctx.asking !== null;
    const together = !room.solo || asking || ctx.guestPlayers.length > 0;
    setHeading(together ? 'Who else woke up?' : 'Who woke up?');
    showCode(!room.solo);
    setCode(room.code);
    recordBox.hidden = together;
    tie.hidden = room.solo;
    setTie(room.together ? 'One shared view' : 'A view per computer');
    setTieHow(room.together ? 'Everybody stays on one screen' : 'Friends elsewhere roam free');
    setDisabled(tie, !ctx.isHost);

    setCrew(together);
    if (together) {
      const people = seated();
      seats.forEach((place, i) => place.show(people[i]));
      orOnline.hidden = room.solo;
      const next = seats[people.length];
      seats.forEach((place, i) => {
        if (i < people.length) return;
        place.el.classList.toggle('is-next', place === next);
        // Moving a field lets go of it, so the way in only moves when the seat it is in has been taken.
        if (place === next) {
          if (ask.parentElement !== place.free) place.free.replaceChildren(here, ask, orOnline);
        } else place.free.replaceChildren(h('strong', '', 'Empty'));
      });
      setAsking(asking);
    } else {
      setAsking(false);
      for (const card of cards) card.mine(me?.classId === card.id);
      if (me && !el.contains(document.activeElement?.closest('.class-card') ?? null)) showDetail(me.classId);
    }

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
    }

    nightName.textContent = `Night ${room.night}`;
    nightLine.textContent = NIGHT_LINES[room.night - 1] ?? '';
    nightBox.classList.toggle('is-first', room.night <= 1);
    nightBox.classList.toggle('is-last', room.night >= Math.min(MAX_NIGHT, profile.nightUnlocked));
    nightBox.classList.toggle('is-locked', !ctx.isHost);
    dust.replaceChildren(gem(), String(profile.stardust));

    const late = underway();
    const ok = late || !ctx.isHost || othersReady();
    const slow = room.players.filter((p) => !isHere(p) && !p.couch && p.connected && !p.ready);
    setGo(late ? 'Join the run' : ctx.isHost ? (ok ? (room.solo ? 'Head out' : 'Start the night') : slow.length === 1 ? `Waiting for ${slow[0].name}` : 'Waiting for the others') : me?.ready ? 'Ready. Wait, no' : 'Ready');
    setDisabled(go, !ok);
    go.classList.toggle('is-on', !late && !ctx.isHost && me?.ready === true);

    if (wantStart && room.phase === 'lobby') {
      wantStart = false;
      // Not from inside this room update: the reply may be another room update.
      if (ctx.isHost ? ok : me?.ready === false) queueMicrotask(onGo);
    }
  }

  function steer(dir: Direction): boolean {
    const { me } = ctx;
    if (!me || document.activeElement !== seats[0].stage) return false;
    if (dir === 'left' || dir === 'right') turn(me, dir === 'right' ? 1 : -1);
    else if (dir === 'up') {
      ctx.sound('click');
      ctx.open('silo', me.id);
    } else {
      ctx.sound('click');
      go.focus({ preventScroll: true });
    }
    return true;
  }

  return { el, refresh, steer, turn, startWhenPossible: (on = true) => void (wantStart = on) };
}
