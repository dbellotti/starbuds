import { BLEEDOUT_SECONDS, CLASSES, ENEMIES, STAGES, VIEW_HEIGHT, couchCentre, couchSpan } from '@starbuds/shared';
import type { ClassId, GameEvent, PlayerSnap, RoomPlayer, Snapshot } from '@starbuds/shared';

import { watched, type RenderFrame } from '../contracts';
import { Arrows } from './arrows';
import { key } from './controls';
import type { Ctx } from './ctx';
import { bind, bindClass, bindFill, bindShow, bindText, gem, h } from './dom';
import { stacksOf } from './stats';
import { Tips } from './tips';
import type { TipState } from './tips';
import { stageCount } from './words';

const BOSS_TICKS: Record<string, number[]> = { howler: [0.5], harvester: [0.5], heart: [0.66, 0.33] };
const CALLOUT_SECONDS = 2.4;
const CARD_SECONDS = 4.2;
const LOW_HEALTH = 0.3;

interface PartyFrame {
  el: HTMLElement;
  update(p: PlayerSnap | undefined): void;
}

export interface Hud {
  el: HTMLElement;
  /** Room, build or class changed. */
  refresh(): void;
  /** A new run begins. */
  reset(): void;
  update(frame: RenderFrame, perf: { fps: number; pingMs: number; drawCalls: number; kbps: number }): void;
  handleEvents(events: GameEvent[], localId: number): void;
  /** Rare: window size or scale changed. */
  resize(rem: number): void;
  /** Moves the skills under the right thumb, or back beside the health bar. */
  setTouch(on: boolean): void;
}

export function createHud(ctx: Ctx, draftRow: HTMLElement): Hud {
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

  /* Bottom centre: vitals */
  const secondaryIcon = h('span', 'slot-art');
  const secondaryCover = h('i', 'slot-cover');
  const secondaryText = h('b', 'slot-count', '');
  const secondary = h('div', 'slot slot-skill', secondaryIcon, secondaryCover, secondaryText, key('secondary', true));
  const hpFill = h('i', 'fill');
  const hpTrail = h('i', 'trail');
  const shieldFill = h('i', 'shield');
  const hpText = h('span', 'hp-text', '');
  const level = h('span', 'level', '');
  const dashes = h('span', 'dashes');
  const health = h('div', 'health', h('div', 'health-row', level, dashes), h('div', 'trough', hpTrail, hpFill, shieldFill, hpText));
  const ultFill = h('span', 'ult-fill', gem());
  const ultIcon = h('span', 'ult-art');
  const ult = h('div', 'ult', gem('ult-empty'), ultFill, ultIcon, key('ultimate', true));
  const vitals = h('div', 'vitals', secondary, health, ult);
  const dashIcon = h('span', 'slot-art');
  const dashCover = h('i', 'slot-cover');
  const dash = h('div', 'slot slot-dash', dashIcon, dashCover, key('dash', true));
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

  const setSecondaryCover = bindFill(secondaryCover, 'Y', 60);
  const setSecondaryText = bindText(secondaryText);
  const setSecondaryReady = bindClass(secondary, 'is-ready');
  const setHp = bindFill(hpFill);
  const setHpTrail = bindFill(hpTrail);
  const setShield = bindFill(shieldFill);
  const setHpNumbers = bindText(hpText);
  const setLevel = bindText(level);
  const setLow = bindClass(health, 'is-low');
  const setUlt = bind((step: number) => (ultFill.style.clipPath = `inset(${100 - step * 2}% 0 0 0)`));
  const setUltReady = bindClass(ult, 'is-ready');
  const setDashCover = bindFill(dashCover, 'Y', 60);
  const setDashReady = bindClass(dash, 'is-ready');
  let dashPips: Array<(value: number) => void> = [];
  const setDashMax = bind((count: number) => {
    const fills = Array.from({ length: count }, () => h('i', 'fill'));
    dashes.replaceChildren(...fills.map((f) => h('span', 'dash', f)));
    dashPips = fills.map((f) => bindFill(f, 'X', 24));
  });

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
  const el = h(
    'section', 'hud', ouch, danger, arrows.el, top, partyBox, perfText, strip,
    h('div', 'hud-bottom', tips.el, draftRow, vitals), h('div', 'xp', xpFill), stageCard, fallen, pad, corner
  );

  /* ---------- State ---------- */
  let frames: Array<{ id: number; frame: PartyFrame }> = [];
  const names = new Map<number, RoomPlayer>();
  const classOf = (id: number): ClassId => names.get(id)?.classId ?? 'hen';
  let last = 0;
  let perfAt = 0;
  let stageIndex = -1;
  let calloutUntil = 0;
  const calloutQueue: Array<[string, string]> = [];
  let artKey = '';
  let buildKey = '';
  const tipState: TipState = { s: null as unknown as Snapshot, me: null as unknown as PlayerSnap, t: 0, hurt: false, usedSecondary: false, picks: 0, friendDown: false };

  function announce(text: string, tone = ''): void {
    if (calloutQueue.length < 4) calloutQueue.push([text, tone]);
  }

  function partyFrame(p: RoomPlayer): PartyFrame {
    const fill = h('i', 'fill');
    const shield = h('i', 'shield');
    const status = h('span', 'state', '');
    const lvl = h('span', 'dim', '');
    // Whoever shares the screen has no health bar of their own at the bottom, so their buttons live here.
    const slots = p.id === ctx.guestId ? (['secondary', 'dash', 'ultimate'] as const).map((slot) => {
      const chip = h('span', 'guest-skill', ctx.icon(`${p.classId}.${slot}`, 1.7));
      return { chip, ready: bindClass(chip, 'is-ready') };
    }) : [];
    const box = h('div', 'mate', ctx.portrait(p.classId, 2.7), h('div', '', h('div', 'mate-row', h('strong', 'who', p.name), lvl), h('div', 'trough', fill, shield), status, slots.length > 0 && h('div', 'guest-skills', ...slots.map((s) => s.chip))));
    box.dataset.gem = p.classId;
    const setFill = bindFill(fill, 'X', 100);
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
        if (slots.length > 0) {
          slots[0].ready(s.secondaryCd <= 0);
          slots[1].ready(s.dashCharges > 0);
          slots[2].ready(s.ult >= 1);
        }
        if (s.status === 'alive') {
          const connected = names.get(p.id)?.connected !== false;
          setMode(connected ? 'alive' : 'gone');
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
      const mates = room.players.filter((p) => p.id !== ctx.localId);
      const nextArt = `${me.classId}|${mates.map((p) => `${p.id}${p.classId}${p.name}`).join()}`;
      if (nextArt !== artKey) {
        artKey = nextArt;
        el.dataset.gem = me.classId;
        secondaryIcon.replaceChildren(ctx.icon(`${me.classId}.secondary`, 2.9));
        dashIcon.replaceChildren(ctx.icon(`${me.classId}.dash`, 2.9));
        ping.hidden = mates.length === 0;
        ultIcon.replaceChildren(ctx.icon(`${me.classId}.ultimate`, 2.5));
        frames = mates.map((p) => ({ id: p.id, frame: partyFrame(p) }));
        partyBox.replaceChildren(...frames.map((f) => f.frame.el));
      }
      const nextBuild = me.build.join();
      if (nextBuild !== buildKey) {
        buildKey = nextBuild;
        tipState.picks = me.build.length;
        strip.replaceChildren(...[...stacksOf(me.build)].map(([id, n]) => h('span', 'chip', ctx.icon(id, 1.7), n > 1 && h('b', '', String(n)))));
      }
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
      setHp(me.hp / me.maxHp);
      setHpTrail(me.hp / me.maxHp);
      setShield(me.shield / me.maxHp);
      setHpNumbers(me.shield >= 1 ? `${Math.ceil(me.hp)} +${Math.ceil(me.shield)}` : `${Math.ceil(me.hp)}/${Math.round(me.maxHp)}`);
      const low = me.status === 'alive' && me.hp < me.maxHp * LOW_HEALTH;
      setLow(low);
      showDanger(low);
      setLevel(`Level ${me.level}`);
      setXp(me.xpNext > 0 ? me.xp / me.xpNext : 0);

      const cd = me.secondaryCd;
      setSecondaryCover(me.secondaryCdMax > 0 ? cd / me.secondaryCdMax : 0);
      setSecondaryText(cd <= 0 ? '' : cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1));
      setSecondaryReady(cd <= 0);
      if (cd > 0) tipState.usedSecondary = true;

      setDashMax(me.dashMax);
      const dashFull = CLASSES[classOf(me.id)].dash.cooldown;
      for (let i = 0; i < dashPips.length; i += 1) {
        dashPips[i](i < me.dashCharges ? 1 : i === me.dashCharges ? 0.92 * (1 - Math.min(1, me.dashCd / dashFull)) : 0);
      }
      setDashCover(me.dashCharges > 0 ? 0 : Math.min(1, me.dashCd / dashFull));
      setDashReady(me.dashCharges > 0);
      setUlt(Math.floor(Math.min(1, me.ult) * 50));
      setUltReady(me.ult >= 1);

      showFallen(me.status !== 'alive');
      if (me.status === 'downed') {
        setFallenMode(me.revive > 0 ? 'reviving' : 'downed');
        setWatching('');
        setFallenFill(me.revive > 0 ? me.revive : me.bleedout / BLEEDOUT_SECONDS);
      } else if (me.status === 'dead') {
        setFallenMode('dead');
        const friend = watched(s.players, frame.localId, frame.guestId);
        setWatching(friend && friend.id !== me.id ? `Watching ${names.get(friend.id)?.name ?? 'a friend'}` : '');
      }

      /* Party */
      for (const { id, frame: mate } of frames) {
        let snap: PlayerSnap | undefined;
        for (const p of s.players) if (p.id === id) snap = p;
        mate.update(snap);
      }

      // Arrows start from the middle of the screen, which is a friend once you are dead.
      const couch = s.players.filter((p) => (p.id === frame.localId || p.id === frame.guestId) && p.status !== 'dead');
      const shares = couch.length > 1;
      const eye = shares ? { id: frame.localId, ...couchCentre(couch) } : watched(s.players, frame.localId, frame.guestId) ?? me;
      arrows.update(s, eye, classOf, shares ? couchSpan(couch, window.innerWidth / window.innerHeight) : VIEW_HEIGHT);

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
        tipState.friendDown = friendDown;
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
            ouch.animate(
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
            if (e.player !== localId) announce(`${names.get(e.player)?.name ?? 'A friend'} is down`, 'bad');
            break;
          case 'revived':
            announce(e.player === localId ? 'You are up' : `${names.get(e.player)?.name ?? 'A friend'} is back up`, 'good');
            break;
          case 'died':
            if (e.player !== localId) announce(`${names.get(e.player)?.name ?? 'A friend'} is gone until the next stage`, 'bad');
            break;
          default:
            break;
        }
      }
    },

    resize: (rem) => arrows.resize(rem),

    setTouch(on) {
      arrows.pad = on;
      // Thumbs live at the bottom, so cards there would be picked by accident. They go up top.
      if (on) {
        pad.append(secondary, ult);
        el.append(draftRow);
      } else {
        vitals.before(draftRow);
        vitals.prepend(secondary);
        vitals.append(ult);
      }
    }
  };
}
