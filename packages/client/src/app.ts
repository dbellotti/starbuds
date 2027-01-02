import { MAX_PLAYERS, USUAL_ASPECT, emptyInput, tallness } from '@starbuds/shared';
import type { ClassId, GameEvent, PlayerInput, RoomState } from '@starbuds/shared';

import { createAudio } from './audio';
import { sceneOf } from './audio/scene';
import type { GuestInput, LocalGuest, RenderFrame, UiActions } from './contracts';
import { createInput } from './input';
import { Assist } from './input/assist';
import { createNetClient } from './net';
import { clearStatusBar, holdScreen, isPhone } from './phone';
import { createRenderer } from './render';
import { Cursor } from './render/cursor';
import { lastGuests, loadGuest, loadProfile, loadSettings, saveGuest, saveGuestNames, saveProfile, saveSettings } from './storage';
import { Telemetry, createSender, forgetBrowser } from './telemetry';
import { createUi } from './ui';

/** Somebody else at this computer: who they are, and what they are holding once they have said so. */
interface Seated extends LocalGuest {
  input: GuestInput | null;
  assist: Assist;
  origin: { x: number; y: number };
}

/** Enemies that stand still for this long need an explanation. */
const QUIET_MS = 1000;

export async function startApp(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) throw new Error('Missing #app');
  clearStatusBar();
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.append(canvas);

  let settings = loadSettings();
  let profile = loadProfile();
  const net = createNetClient();
  const audio = createAudio();
  const renderer = createRenderer();
  const input = createInput(canvas);
  const ui = createUi();
  const cursor = new Cursor(canvas);

  const telemetry = new Telemetry(
    createSender(() => settings.shareStats),
    () => ({ phone: isPhone(), build_date: __BUILD_DATE__, controls: input.device, detail: settings.quality })
  );
  window.addEventListener('pagehide', () => telemetry.ended('closed'));
  window.addEventListener('error', () => telemetry.failed());

  let room: RoomState | null = null;
  let localId = 0;
  /** In the order they sat down. */
  let guests: Seated[] = [];
  /** The name for whoever is being waited for, null while nobody is. */
  let asking: string | null = null;
  /** Set when the host has already told the player why the session is ending. */
  let explained = false;
  /** The banner is up because the world has stopped arriving, though the line has not been given up yet. */
  let quiet = false;

  const joinCode = new URLSearchParams(location.search).get('room')?.toUpperCase().slice(0, 4) || null;
  const setUrlRoom = (code: string | null): void => {
    const url = new URL(location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    history.replaceState(null, '', url);
  };

  const showGuests = (): void => ui.setGuests(guests, asking);
  const guestOf = (id: number): Seated | undefined => guests.find((g) => g.id === id);

  const stopAsking = (): void => {
    input.stopWaiting();
    asking = null;
  };

  const dropGuest = (gone: Seated): void => {
    if (gone.input) input.dropGuest(gone.input);
    if (gone.id) net.dropGuest(gone.id);
    guests = guests.filter((g) => g !== gone);
  };

  const dropGuests = (): void => {
    stopAsking();
    for (const g of guests) dropGuest(g);
    showGuests();
  };

  /** Progress is kept by name, so two people here cannot share one. */
  const freeName = (wanted: string): string => {
    const taken = (name: string): boolean => guests.some((g) => g.name.toLowerCase() === name.toLowerCase());
    const base = wanted.trim().replace(/\s+/g, ' ');
    if (!base) {
      let n = guests.length + 2;
      while (taken(`Player ${n}`)) n += 1;
      return `Player ${n}`;
    }
    let name = base;
    for (let n = 2; taken(name); n += 1) name = `${base.slice(0, 14)} ${n}`;
    return name;
  };

  const seat = (guest: Pick<Seated, 'id' | 'name' | 'profile' | 'input'>): void => {
    guests = [...guests, { ...guest, device: guest.input?.device ?? null, assist: new Assist(), origin: { x: 0, y: 0 } }];
  };

  const askGuest = (): void => {
    if (guests.length + 1 >= MAX_PLAYERS) return;
    // Somebody already here comes first.
    if (guests.some((g) => !g.input)) {
      reclaim();
      return;
    }
    const last = lastGuests()[guests.length] ?? '';
    asking = guests.some((g) => g.name.toLowerCase() === last.toLowerCase()) ? '' : last;
    input.awaitGuest((how) => {
      audio.ui('ready');
      const name = freeName(asking ?? '');
      const progress = loadGuest(name);
      asking = null;
      seat({ id: 0, name, profile: progress, input: how });
      net.addGuest(name, progress);
      showGuests();
    });
    showGuests();
  };

  /** The page was reloaded mid-game. Seats were kept, but nobody has said yet what they are holding; one after another. */
  const reclaim = (): void => {
    const next = guests.find((g) => !g.input);
    if (!next) return;
    const arrows = guests.some((g) => g.device === 'keys') ? '' : ', or Enter for the arrow keys,';
    ui.showError(`${next.name}: press A on your controller${arrows} to carry on.`);
    input.awaitGuest((how) => {
      audio.ui('ready');
      next.input = how;
      next.device = how.device;
      showGuests();
      if (room) ui.setRoom(room, localId);
      reclaim();
    });
  };

  const backToTitle = (): void => {
    dropGuests();
    room = null;
    localId = 0;
    ui.setRoom(null, 0);
    setUrlRoom(null);
    ui.showTitle(null);
  };

  const connect = (attempt: Promise<void>): void => {
    void audio.unlock();
    attempt.catch((error: unknown) => {
      ui.showError(error instanceof Error ? error.message : 'Could not connect.');
      net.leave();
      backToTitle();
    });
  };

  const actions: UiActions = {
    startSolo: (name, couch) => connect(net.startSolo(name, profile).then(() => {
      if (couch) askGuest();
    })),
    createRoom: (name) => connect(net.joinOnline(name, null, profile)),
    joinRoom: (name, code) => connect(net.joinOnline(name, code.toUpperCase(), profile)),
    leave: () => {
      telemetry.ended('left');
      net.leave();
      backToTitle();
    },
    send: (message, from = localId) => {
      if (from !== localId) {
        net.sendGuest(from, message);
        return;
      }
      if (message.type === 'draft-pick') telemetry.chose(message.draftId, message.index);
      if (message.type === 'draft-reroll') telemetry.chose(message.draftId, null);
      net.send(message);
    },
    changeSettings: (next) => {
      if (settings.shareStats && !next.shareStats) forgetBrowser();
      settings = next;
      saveSettings(next);
      renderer.applySettings(next);
      audio.applySettings(next);
      ui.setSettings(next);
    },
    sound: (sound) => audio.ui(sound),
    rate: (verdict) => telemetry.rated(verdict),
    askGuest: (on) => {
      if (on) askGuest();
      else {
        stopAsking();
        showGuests();
      }
    },
    nameGuest: (name) => {
      if (asking !== null) asking = name;
    },
    removeGuest: (id) => {
      const gone = guestOf(id);
      if (!gone) return;
      stopAsking();
      dropGuest(gone);
      showGuests();
      reclaim();
      if (room) ui.setRoom(room, localId);
    }
  };

  ui.mount(root, actions, renderer);
  ui.setSettings(settings);
  ui.setProfile(profile);
  audio.applySettings(settings);
  await renderer.init(canvas, settings, (p) => ui.setLoading(p));
  ui.showTitle(joinCode);
  telemetry.opened(profile.runs > 0);

  const unlock = (): void => void audio.unlock();
  window.addEventListener('pointerdown', unlock);
  // For touch only the end of a tap counts as permission to make noise.
  window.addEventListener('pointerup', unlock);
  window.addEventListener('keydown', unlock);
  // The window reports a rotation or a vanishing address bar before the page has settled; the canvas knows its real size.
  new ResizeObserver(() => renderer.resize()).observe(canvas);
  window.addEventListener('resize', () => renderer.resize());
  holdScreen();
  input.onAction((action, from) => {
    const id = from ? guests.find((g) => g.input === from)?.id ?? 0 : 0;
    // Sat down a moment ago, and the room has not answered yet.
    if (from && !id) return;
    if (action === 'ping' && !ui.capturesInput) {
      if (from) return;
      const at = lastAim;
      net.send({ type: 'ping-world', x: at.x, y: at.y });
      return;
    }
    ui.handleAction(action, id);
  });

  net.onGuest((message, id) => {
    if (message.type === 'draft') {
      ui.setDraft(message.draft, id);
      return;
    }
    if (message.type === 'error') {
      if (message.message) ui.showError(message.message);
      // Without an id it is about somebody who never got a seat.
      const gone = guests.find((g) => g.id === id);
      if (gone) dropGuest(gone);
      showGuests();
      if (gone && !gone.input) {
        input.stopWaiting();
        reclaim();
      }
      return;
    }
    const known = guestOf(id) ?? (message.type === 'welcome' ? guests.find((g) => g.id === 0) : undefined);
    if (known) Object.assign(known, { id, profile: message.profile });
    else if (message.type === 'welcome') seat({ id, name: '', profile: message.profile, input: null });
    const guest = guestOf(id);
    if (!guest) return;
    if (message.type === 'welcome') {
      guest.name = message.room.players.find((p) => p.id === id)?.name ?? guest.name;
      saveGuestNames(guests.map((g) => g.name));
    }
    saveGuest(guest.name, message.profile);
    showGuests();
    if (!guest.input && guests.find((g) => !g.input) === guest) reclaim();
  });

  net.onStatus((status) => {
    ui.setStatus(status);
    quiet = false;
    if (status === 'reconnecting') telemetry.reconnecting();
    if (status === 'closed' && room) {
      telemetry.ended('disconnected');
      if (!explained) ui.showError('The connection dropped and could not be recovered.');
      backToTitle();
    }
  });
  net.onMessage((message) => {
    switch (message.type) {
      case 'welcome':
        explained = false;
        localId = message.playerId;
        profile = message.profile;
        saveProfile(profile);
        ui.setProfile(profile);
        applyRoom(message.room);
        // The seat may remember how the screen was held before.
        toldAspect = 0;
        tellAspect();
        break;
      case 'room':
        applyRoom(message.room);
        break;
      case 'level':
        renderer.loadLevel(message.level);
        break;
      case 'draft':
        ui.setDraft(message.draft, localId);
        telemetry.offered(message.draft);
        break;
      case 'profile':
        profile = message.profile;
        saveProfile(profile);
        ui.setProfile(profile);
        break;
      case 'error':
        // A refused request leaves the session running; anything else ends it.
        if (message.code !== 'invalid') explained = true;
        ui.showError(message.message);
        break;
      case 'latency':
        break;
    }
  });

  /** Turning a tablet mid-run counts too. Screens held sideways all look the same to the sim, so they stay quiet. */
  let toldAspect = USUAL_ASPECT;
  function tellAspect(): void {
    if (!room || canvas.clientHeight === 0) return;
    const real = Math.round((canvas.clientWidth / canvas.clientHeight) * 100) / 100;
    const aspect = tallness(real) > 1 ? real : USUAL_ASPECT;
    if (aspect === toldAspect) return;
    toldAspect = aspect;
    net.send({ type: 'view', aspect });
  }
  let settling = 0;
  new ResizeObserver(() => {
    clearTimeout(settling);
    settling = window.setTimeout(tellAspect, 150);
  }).observe(canvas);

  function applyRoom(next: RoomState): void {
    room = next;
    telemetry.room(next, localId, profile);
    if (!next.solo) setUrlRoom(next.code);
    renderer.setPlayers(next.players);
    audio.setPlayers(next.players);
    ui.setRoom(next, localId);
  }

  let lastAim = { x: 0, y: 0 };
  let last = performance.now();
  const origin = { x: 0, y: 0 };
  const toWorld = (x: number, y: number): { x: number; y: number } => renderer.toWorld(x, y);
  const toScreen = (x: number, y: number): { x: number; y: number } => renderer.toScreen(x, y);
  const idle = emptyInput();
  const assist = new Assist();
  let view: RenderFrame | null = null;

  const samples = new Map<number, PlayerInput>();
  function guestSamples(): ReadonlyMap<number, PlayerInput> {
    samples.clear();
    for (const { id, input: held, assist: help, origin: at } of guests) {
      if (!held || !id) continue;
      const sample = held.sample(at);
      if (view && input.enabled) {
        // The arrow keys have nothing to aim with and no key left to attack with.
        const keys = held.device === 'keys';
        help.apply(sample, { ...view, localId: id }, keys ? 'kbm' : 'gamepad', held.aiming, keys || settings.autoFire, classIdOf(id));
      }
      samples.set(id, sample);
    }
    return samples;
  }

  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const playing = room?.phase === 'playing';
    input.enabled = playing && !ui.capturesInput;
    input.drafting = ui.drafting;
    // Somebody who lets Auto attack aim and leaves the mouse alone has no use for a cursor.
    const pointer = input.device === 'kbm' && (input.aiming || !settings.autoFire);
    cursor.show(!input.enabled ? null : pointer ? classIdOf(localId) : 'hidden');
    if (room) {
      const sample = playing ? input.sample(toWorld, origin, toScreen) : idle;
      const { ax, ay } = sample;
      if (playing && view && input.enabled) {
        const autoFire = settings.autoFire || input.device === 'touch';
        assist.apply(sample, view, input.device, input.aiming, autoFire, classIdOf(localId));
      }
      // Pings go where the mouse points, even while Auto attack aims elsewhere.
      if (playing) lastAim = input.device === 'kbm' && input.aiming ? { x: ax, y: ay } : { x: sample.ax, y: sample.ay };
      if (input.enabled && input.device === 'gamepad') ui.holdsPad();
      net.update(sample, now, playing ? guestSamples() : undefined);
      if (net.status === 'online' && quiet !== net.stats.quietMs > QUIET_MS) {
        quiet = !quiet;
        ui.setStatus(quiet ? 'reconnecting' : 'online');
      }
    }

    const frame = playing ? net.frame(now) : null;
    view = frame;
    const events = net.takeEvents();
    if (frame) {
      const me = frame.snapshot.players.find((p) => p.id === localId);
      let standing = me?.status === 'alive';
      for (const g of guests) {
        const p = frame.snapshot.players.find((x) => x.id === g.id);
        if (!p) continue;
        g.origin.x = p.x;
        g.origin.y = p.y;
        standing ||= p.status === 'alive';
      }
      if (me) {
        origin.x = me.x;
        origin.y = me.y;
        if (!frame.snapshot.paused) {
          telemetry.frame(dt, frame.snapshot.stage.index, frame.snapshot.stage.phase, me.level, quiet || net.status !== 'online');
        }
      }
      if (events.length > 0) {
        renderer.handleEvents(events, localId);
        audio.handleEvents(events, localId, origin);
        ui.handleEvents(events, localId);
        rumble(events);
      }
      renderer.render(frame, dt);
      ui.update(frame, {
        fps: renderer.stats.fps, pingMs: net.stats.pingMs, drawCalls: renderer.stats.drawCalls, kbps: net.stats.kbps
      });
      audio.setIntensity(intensityOf(frame));
      audio.setHealth(me ? me.hp / me.maxHp : 1);
      audio.setMuffled(frame.snapshot.paused || !standing);
    } else {
      renderer.renderMenu(dt, room ? 'lobby' : 'title');
      audio.setIntensity(0.3);
      audio.setHealth(1);
      audio.setMuffled(false);
    }
    audio.setScene(sceneOf(room, frame?.snapshot ?? null), frame?.snapshot.stage.index);
  };

  function classIdOf(id: number): ClassId {
    return room?.players.find((p) => p.id === id)?.classId ?? 'hen';
  }

  function rumble(events: GameEvent[]): void {
    for (const e of events) {
      const guest = 'player' in e ? guestOf(e.player)?.input : null;
      if (guest && e.type === 'hurt') guest.rumble(0.6, 120);
      else if (guest && e.type === 'cast' && e.ability === 'ultimate') guest.rumble(0.9, 260);
      else if (e.type === 'hurt' && e.player === localId) input.rumble(0.6, 120);
      else if (e.type === 'cast' && e.player === localId && e.ability === 'ultimate') input.rumble(0.9, 260);
      else if (e.type === 'boss-dead') input.rumble(1, 500);
    }
  }

  requestAnimationFrame(loop);
}

/** How hard the music should push: nearby pressure, the shard surge and low health all count. */
function intensityOf(frame: RenderFrame): number {
  const { snapshot, localId } = frame;
  const me = snapshot.players.find((p) => p.id === localId);
  if (!me) return 0;
  if (snapshot.stage.phase === 'boss') return 1;
  let pressure = 0;
  for (const e of snapshot.enemies) {
    const d = Math.hypot(e.x - me.x, e.y - me.y);
    if (d < 420) pressure += (e.elite ? 4 : 1) * (1 - d / 600);
  }
  const surge = snapshot.stage.shards.some((s) => s.active) ? 0.25 : 0;
  const hurt = me.hp < me.maxHp * 0.35 ? 0.2 : 0;
  return Math.min(1, pressure / 22 + surge + hurt);
}
