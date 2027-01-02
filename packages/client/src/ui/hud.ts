import { BLEEDOUT_SECONDS, ENEMIES, STAGES, VIEW_HEIGHT, couchCentre, couchSpan } from '@starbuds/shared';
import type { ClassId, GameEvent, PlayerSnap, RoomPlayer, Snapshot } from '@starbuds/shared';

import { canCashIn, watched, type GuestDevice, type RenderFrame } from '../contracts';
import { Arrows } from './arrows';
import { withKeys } from './controls';
import type { Ctx } from './ctx';
import { bind, bindClass, bindFill, bindShow, bindText, gem, h } from './dom';
import { stacksOf } from './stats';
import { Tips } from './tips';
import type { TipState } from './tips';
import { LOW_HEALTH, createVitals, type Vitals } from './vitals';
import { stageCount } from './words';

const BOSS_TICKS: Record<string, number[]> = { howler: [0.5], harvester: [0.5], heart: [0.66, 0.33] };
const CALLOUT_SECONDS = 2.4;
const CARD_SECONDS = 4.2;

interface PartyFrame {
  el: HTMLElement;
  update(p: PlayerSnap | undefined): void;
}

/** A guest's controls, in their own corner while a run is young. */
const GUEST_HINT: Record<GuestDevice | 'none', string> = {
  none: 'Press {take} on a controller, or Enter for the arrow keys, to carry on.',
  pad: '{move} to move, {primary} to attack, {dash} to dash.',
  keys: '{move} to move, {dash} to dash. You attack by yourself.'
};

export interface Hud {
  el: HTMLElement;
  /** Room, build or class changed. */
  refresh(): void;
  /** A new run begins. */
  reset(): void;
  update(frame: RenderFrame, perf: { fps: number; pingMs: number; drawCalls: number; kbps: number }): void;
  handleEvents(events: GameEvent[], localId: number): void;
  /** Rare: window size or scale changed. */
  resize(rem: number, width: number, height: number): void;
  /** Moves the skills under the right thumb, or back beside the health bar. */
  setTouch(on: boolean): void;
}

export function createHud(ctx: Ctx, draftRow: HTMLElement, guestDraftRows: readonly HTMLElement[]): Hud {
  let cardLeft = 0;

  /* Top centre: clock and shards, or the boss */
  const clock = h('strong', 'clock', '');
  const shards = [0, 1, 2].map(() => {
    const fill = gem('shard-fill');
    const el = h('span', 'shard', gem('shard-empty'), h('span', 'shard-clip', fill));
    const clip = el.lastElementChild as HTMLElement;
    return {
      el,
      fill: bind((step: number) => (clip.style.clipPath = `inset(${100 - step * 5}% 0 0 0)`)),
      active: bindClass(el, 'is-active'),
      done: bindClass(el, 'is-done')
    };
  });
  const stageName = h('span', 'stage-name', '');
  const hunt = h('div', 'hunt', h('div', 'hunt-row', shards[0].el, shards[1].el, shards[2].el, clock), stageName);
  const bossFill = h('i', 'fill');
  const bossTrail = h('i', 'trail');
  const bossTicks = h('span', 'ticks');
  const bossName = h('strong', '', '');
  const boss = h('div', 'boss', bossName, h('div', 'trough', bossTrail, bossFill, bossTicks));
  const callout = h('div', 'callout');
  const top = h('div', 'hud-top', hunt, boss, callout);

  const setClock = bindText(clock);
  const setUrgent = bindClass(clock, 'is-urgent');
  const setStage = bindText(stageName);
  const showHunt = bindShow(hunt);
  const showBoss = bindShow(boss);
  const setBossFill = bindFill(bossFill);
  const setBossTrail = bindFill(bossTrail);
  const setBossKind = bind((kind: string) => {
    bossName.textContent = ENEMIES[kind as keyof typeof ENEMIES]?.name ?? '';
    bossTicks.replaceChildren(...(BOSS_TICKS[kind] ?? []).map((at) => {
      const tick = h('i');
      tick.style.left = `${at * 100}%`;
      return tick;
    }));
  });

  /* Bottom centre: vitals. With others at this computer, one in each corner. */
  const own = createVitals(ctx);
  const { secondary, dash, ult } = own;
  const vitals = own.el;
  /* `data-touch` is what packages/client/src/input/touch.ts looks for. */
  secondary.dataset.touch = 'secondary';
  ult.dataset.touch = 'ultimate';
  dash.dataset.touch = 'dash';
  const pad = h('div', 'pad', dash);
  const ping = h('div', 'corner-button', 'Ping');
  ping.dataset.touch = 'ping';
  const menu = h('button', 'corner-button', 'Menu');
  menu.type = 'button';
  ctx.wire(menu, () => ctx.open('pause'));
  const corner = h('div', 'corner', ping, menu);

  const xpFill = h('i', 'fill');
  const setXp = bindFill(xpFill, 'X', 600);
  const strip = h('div', 'build-strip');
  const partyBox = h('div', 'hud-party');
  const perfText = h('div', 'perf', '');
  const setPerf = bindText(perfText);
  const showPerf = bindShow(perfText);
  const ouch = h('div', 'ouch');
  const danger = h('div', 'danger');
  const showDanger = bindShow(danger);

  /* Stage title card, downed and dead */
  const cardCount = h('strong', 'stage-count', '');
  const cardTitle = h('h2', '', '');
  const cardLine = h('p', '', '');
  const stageCard = h('div', 'stage-card', cardCount, cardTitle, cardLine);
  const showCard = bindShow(stageCard);
  const fallenTitle = h('h2', '', '');
  const fallenLine = h('p', '', '');
  const fallenFill = h('i', 'fill');
  const fallenBar = h('div', 'trough', fallenFill);
  const watching = h('strong', '', '');
  const setWatching = bindText(watching);
  const fallen = h('div', 'fallen', fallenTitle, fallenBar, watching, fallenLine);
  const showFallen = bindShow(fallen);
  const setFallenFill = bindFill(fallenFill);
  const setFallenMode = bind((mode: 'downed' | 'reviving' | 'dead') => {
    cardLeft = 0;
    const solo = ctx.alone;
    fallenBar.hidden = mode === 'dead';
    fallen.classList.toggle('is-reviving', mode === 'reviving');
    // Out of the way of the friend you are watching.
    fallen.classList.toggle('is-watching', mode === 'dead' && !solo);
    fallenTitle.textContent = mode === 'dead' ? solo ? 'Dead' : 'Dead, for now' : mode === 'reviving' ? 'Getting up' : 'You are down';
    fallenLine.textContent = mode === 'dead'
      ? solo ? 'That was the last of your wind.' : 'Back at the next stage, if they make it.'
      : mode === 'reviving' ? 'Somebody likes you.' : solo ? 'Get up. Get up get up get up.' : 'Hold on. A friend standing next to you fixes this.';
  });

  const arrows = new Arrows();
  const tips = new Tips();
  const bottom = h('div', 'hud-bottom', tips.el, vitals);
  /* In seat order: the bottom corners first, so two never have to look up. */
  const corners = ['', 'is-right', 'is-top', 'is-top is-right'].map((where) => h('div', `couch-side ${where}`));
  const el = h(
    'section', 'hud', ouch, danger, arrows.el, top, partyBox, perfText, strip,
    bottom, ...corners, h('div', 'xp', xpFill), stageCard, fallen, pad, corner, draftRow
  );

  /* ---------- State ---------- */
  let frames: Array<{ id: number; frame: PartyFrame }> = [];
  const names = new Map<number, RoomPlayer>();
  const classOf = (id: number): ClassId => names.get(id)?.classId ?? 'hen';
  const ripeFor = (s: Snapshot, p: PlayerSnap): boolean => {
    const build = names.get(p.id)?.build;
    return build !== undefined && s.enemies.some((e) => canCashIn(p, build, e));
  };
  let last = 0;
  let perfAt = 0;
  let stageIndex = -1;
  let calloutUntil = 0;
  const calloutQueue: Array<[string, string]> = [];
  interface GuestCorner {
    id: number;
    vitals: Vitals;
    strip: HTMLElement;
    build: string;
    showHint(on: boolean): void;
  }
  let guests: GuestCorner[] = [];
  let couchKey = '';
  /** A corner each while somebody shares the screen, or everything back in the middle. */
  function setCouch(): void {
    const here = ctx.guestPlayers.map((p) => ({ id: p.id, device: ctx.guest(p.id)?.device ?? null }));
    const next = here.map((g) => `${g.id}${g.device}`).join();
    if (next === couchKey) return;
    couchKey = next;
    el.classList.toggle('is-couch', here.length > 0);
    el.dataset.here = String(here.length + 1);
    if (here.length > 0) corners[0].replaceChildren(draftRow, strip, vitals);
    else {
      bottom.append(vitals);
      el.append(strip, draftRow);
    }
    guests = here.map(({ id, device }) => {
      const hint = h('div', 'tip', ...withKeys(GUEST_HINT[device ?? 'none'], device ?? 'pad'));
      const show = bindShow(hint);
      return { id, vitals: createVitals(ctx, device ?? 'pad'), strip: h('div', 'build-strip'), build: '', showHint: device ? show : () => show(true), hint };
    }).map(({ hint, ...corner }, i) => {
      corners[i + 1].replaceChildren(guestDraftRows[i], hint, corner.strip, corner.vitals.el);
      return corner;
    });
    for (const empty of corners.slice(here.length + 1)) empty.replaceChildren();
  }
  const chips = (build: string[]): HTMLElement[] =>
    [...stacksOf(build)].map(([id, n]) => h('span', 'chip', ctx.icon(id, 1.7), n > 1 && h('b', '', String(n))));

  let artKey = '';
  let buildKey = '';
  const tipState: TipState = { s: null as unknown as Snapshot, me: null as unknown as PlayerSnap, t: 0, hurt: false, usedSecondary: false, picks: 0, friendDown: false, aimsByHand: false };

  function announce(text: string, tone = ''): void {
    if (calloutQueue.length < 4) calloutQueue.push([text, tone]);
  }

  function partyFrame(p: RoomPlayer): PartyFrame {
    const fill = h('i', 'fill');
    const shield = h('i', 'shield');
    const status = h('span', 'state', '');
    const lvl = h('span', 'dim', '');
    const box = h('div', 'mate', ctx.portrait(p.classId, 2.7), h('div', '', h('div', 'mate-row', h('strong', 'who', p.name), lvl), h('div', 'trough', fill, shield), status));
    box.dataset.gem = p.classId;
    const setBar = bindFill(fill, 'X', 100);
    // Small screens show the same as a ring around the portrait.
    const setRing = bind((v: string) => box.style.setProperty('--hp', v));
    const setFill = (k: number): void => {
      setBar(k);
      setRing(k.toFixed(2));
    };
    const setShieldFill = bindFill(shield, 'X', 50);
    const setStatus = bindText(status);
    const setLvl = bindText(lvl);
    const setMode = bind((mode: string) => (box.dataset.mode = mode));
    return {
      el: box,
      update(s) {
        if (!s) {
          setMode('gone');
          setStatus(names.get(p.id)?.connected === false ? 'Lost signal' : '');
          return;
        }
        setLvl(String(s.level));
        if (s.status === 'alive') {
          const connected = names.get(p.id)?.connected !== false;
          setMode(!connected ? 'gone' : s.hp < s.maxHp * LOW_HEALTH ? 'low' : 'alive');
          setStatus(connected ? '' : 'Lost signal');
          setFill(s.hp / s.maxHp);
          setShieldFill(s.shield / s.maxHp);
        } else if (s.status === 'downed') {
          setMode(s.revive > 0 ? 'reviving' : 'downed');
          setStatus(s.revive > 0 ? 'Getting up' : `Down ${Math.ceil(s.bleedout)}`);
          setFill(s.revive > 0 ? s.revive : s.bleedout / BLEEDOUT_SECONDS);
          setShieldFill(0);
        } else {
          setMode('dead');
          setStatus('Dead');
          setFill(0);
          setShieldFill(0);
        }
      }
    };
  }

  return {
    el,

    refresh() {
      const { room, me } = ctx;
      if (!room || !me) return;
      names.clear();
      for (const p of room.players) names.set(p.id, p);
      const shared = ctx.guestPlayers;
      setCouch();
      const mates = room.players.filter((p) => p.id !== ctx.localId && !shared.includes(p));
      const nextArt = `${me.classId}|${shared.map((p) => p.classId).join()}${couchKey}|${mates.map((p) => `${p.id}${p.classId}${p.name}`).join()}`;
      if (nextArt !== artKey) {
        artKey = nextArt;
        el.dataset.gem = me.classId;
        own.setHero(me.classId);
        shared.forEach((p, i) => guests[i].vitals.setHero(p.classId));
        ping.hidden = mates.length === 0;
        frames = mates.map((p) => ({ id: p.id, frame: partyFrame(p) }));
        partyBox.replaceChildren(...frames.map((f) => f.frame.el));
      }
      const nextBuild = me.build.join();
      if (nextBuild !== buildKey) {
        buildKey = nextBuild;
        tipState.picks = me.build.length;
        strip.replaceChildren(...chips(me.build));
      }
      shared.forEach((p, i) => {
        const guest = guests[i];
        if (p.build.join() === guest.build) return;
        guest.build = p.build.join();
        guest.strip.replaceChildren(...chips(p.build));
      });
    },

    reset() {
      stageIndex = -1;
      calloutQueue.length = 0;
      calloutUntil = 0;
      callout.replaceChildren();
      tips.hide();
      Object.assign(tipState, { t: 0, hurt: false, usedSecondary: false, friendDown: false });
    },

    update(frame, perf) {
      const s = frame.snapshot;
      let me: PlayerSnap | undefined;
      let friendDown = false;
      for (const p of s.players) {
        if (p.id === frame.localId) me = p;
        else if (p.status === 'downed') friendDown = true;
      }
      if (!me) return;
      const now = performance.now();
      const dt = last === 0 ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;

      /* Stage */
      const stage = s.stage;
      const def = STAGES[Math.min(stage.index, STAGES.length - 1)];
      if (stage.index !== stageIndex) {
        stageIndex = stage.index;
        cardLeft = CARD_SECONDS;
        cardCount.textContent = stageCount(stage.index);
        cardTitle.textContent = def.name;
        cardLine.textContent = def.subtitle;
        setStage(`${stage.index + 1} of ${STAGES.length}: ${def.name}`);
      }
      // A draft can open the moment a run starts; the title waits its turn.
      if (!s.paused) cardLeft -= dt;
      showCard(cardLeft > 0 && !s.paused);

      let bossHp = -1;
      if (stage.phase === 'boss') {
        for (const e of s.enemies) {
          if (e.id !== stage.bossId) continue;
          bossHp = e.hp;
          setBossKind(e.kind);
          break;
        }
      }
      showBoss(bossHp >= 0);
      showHunt(bossHp < 0);
      if (bossHp >= 0) {
        setBossFill(bossHp);
        setBossTrail(bossHp);
      } else if (stage.phase === 'cleared') {
        setClock('Rift open');
        setUrgent(false);
      } else {
        const left = Math.ceil(stage.phase === 'hunt' ? stage.timer : 240);
        setClock(stage.phase === 'boss' ? '0:00' : `${Math.floor(left / 60)}:${left % 60 < 10 ? '0' : ''}${left % 60}`);
        setUrgent(stage.phase === 'hunt' && left <= 30);
      }
      for (let i = 0; i < shards.length; i += 1) {
        const shard = stage.shards[i];
        shards[i].fill(shard ? (shard.done ? 20 : Math.floor(shard.progress * 20)) : 0);
        shards[i].active(shard?.active === true && !shard.done);
        shards[i].done(shard?.done === true);
      }

      /* Me */
      const shares = guests.length > 0;
      own.update(me, shares ? names.get(me.id)?.name ?? '' : '', ripeFor(s, me));
      let allDead = me.status === 'dead';
      for (const guest of guests) {
        let snap: PlayerSnap | undefined;
        for (const p of s.players) if (p.id === guest.id) snap = p;
        if (!snap) continue;
        guest.vitals.update(snap, names.get(guest.id)?.name ?? '', ripeFor(s, snap));
        if (snap.status !== 'dead') allDead = false;
      }
      showDanger(!shares && me.status === 'alive' && me.hp < me.maxHp * LOW_HEALTH);
      setXp(me.xpNext > 0 ? me.xp / me.xpNext : 0);
      if (me.secondaryCd > 0) tipState.usedSecondary = true;

      // Several on one screen: "you" means nobody, and the corners say who is down.
      showFallen(shares ? allDead : me.status !== 'alive');
      if (me.status === 'downed') {
        setFallenMode(me.revive > 0 ? 'reviving' : 'downed');
        setWatching('');
        setFallenFill(me.revive > 0 ? me.revive : me.bleedout / BLEEDOUT_SECONDS);
      } else if (me.status === 'dead') {
        setFallenMode('dead');
        const friend = watched(s.players, frame.localId, frame.guestIds);
        setWatching(friend && friend.id !== me.id ? `Watching ${names.get(friend.id)?.name ?? 'a friend'}` : '');
      }

      /* Party */
      for (const { id, frame: party } of frames) {
        let snap: PlayerSnap | undefined;
        for (const p of s.players) if (p.id === id) snap = p;
        party.update(snap);
      }

      // Arrows start from the middle of the screen, which is a friend once you are dead.
      const crew = s.players.filter((p) => frame.crew.includes(p.id) && p.status !== 'dead');
      const tied = crew.length > 1;
      const eye = tied ? { id: frame.localId, ...couchCentre(crew) } : watched(s.players, frame.localId, frame.guestIds) ?? me;
      arrows.update(s, eye, classOf, tied ? couchSpan(crew, arrows.aspect) : VIEW_HEIGHT);

      if (now > calloutUntil) {
        const next = calloutQueue.shift();
        if (next) {
          callout.replaceChildren(h('span', next[1], next[0]));
          calloutUntil = now + CALLOUT_SECONDS * 1000;
        } else if (calloutUntil > 0) {
          callout.replaceChildren();
          calloutUntil = 0;
        }
      }

      if (!s.paused) {
        tipState.s = s;
        tipState.me = me;
        tipState.t += dt;
        for (const guest of guests) guest.showHint(tipState.t > 1 && tipState.t < 16);
        tipState.friendDown = friendDown;
        tipState.aimsByHand = !ctx.settings.autoFire && el.closest<HTMLElement>('.ui')?.dataset.device === 'kbm';
        tips.update(tipState, dt);
      }

      showPerf(ctx.settings.showStats);
      if (ctx.settings.showStats && now - perfAt > 500) {
        perfAt = now;
        setPerf(`${Math.round(perf.fps)} fps  ${Math.round(perf.pingMs)} ms  ${perf.drawCalls} draws  ${perf.kbps.toFixed(1)} kB/s`);
      }
    },

    handleEvents(events, localId) {
      for (const e of events) {
        switch (e.type) {
          case 'hurt':
            if (e.player !== localId) break;
            tipState.hurt = true;
            if (guests.length === 0) ouch.animate(
              [{ opacity: (ctx.settings.reducedFlashing ? 0.15 : 0.35) + Math.min(0.3, e.amount / 90) }, { opacity: 0 }],
              { duration: 380, easing: 'ease-out' }
            );
            break;
          case 'shard-done': {
            announce('Shard absorbed', 'good');
            break;
          }
          case 'boss-spawn':
            announce(`${ENEMIES[e.kind].name} is awake`, 'bad');
            break;
          case 'boss-dead':
            announce(`${ENEMIES[e.kind].name} is not getting up`, 'good');
            break;
          case 'downed':
            if (guests.length > 0 || e.player !== localId) announce(`${names.get(e.player)?.name ?? 'A friend'} is down`, 'bad');
            break;
          case 'revived':
            announce(e.player === localId && guests.length === 0 ? 'You are up' : `${names.get(e.player)?.name ?? 'A friend'} is back up`, 'good');
            break;
          case 'died':
            if (guests.length > 0 || e.player !== localId) announce(`${names.get(e.player)?.name ?? 'A friend'} is gone until the next stage`, 'bad');
            break;
          default:
            break;
        }
      }
    },

    resize: (rem, width, height) => arrows.resize(rem, width, height),

    setTouch(on) {
      arrows.pad = on;
      if (on) {
        pad.append(secondary, ult);
        el.append(draftRow);
      } else {
        if (guests.length > 0) corners[0].prepend(draftRow);
        else bottom.append(vitals);
        vitals.prepend(secondary);
        vitals.append(ult);
      }
    }
  };
}
