import { USUAL_ASPECT, emptyInput, tallness } from '@starbuds/shared';
import type { ClassId, GameEvent, PlayerInput, RoomState } from '@starbuds/shared';

import { createAudio } from './audio';
import { sceneOf } from './audio/scene';
import type { RenderFrame, UiActions } from './contracts';
import { createInput } from './input';
import { Assist } from './input/assist';
import { createNetClient } from './net';
import { clearStatusBar, holdScreen, isPhone } from './phone';
import { createRenderer } from './render';
import { Cursor } from './render/cursor';
import { lastGuest, loadGuest, loadProfile, loadSettings, saveGuest, saveProfile, saveSettings } from './storage';
import { Telemetry, createSender, forgetBrowser } from './telemetry';
import { createUi } from './ui';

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
  let guestName = lastGuest();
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

  const dropGuest = (): void => {
    input.dropGuest();
    net.dropGuest();
    ui.setGuest('none', 0);
  };

  const backToTitle = (): void => {
    dropGuest();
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
      if (couch) actions.guest(true);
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
        net.sendGuest(message);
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
    guest: (wanted) => {
      if (wanted) {
        input.awaitGuest((how) => {
          audio.ui('ready');
          guestName = guestName.trim().replace(/\s+/g, ' ') || 'Player 2';
          net.addGuest(guestName, loadGuest(guestName));
          ui.setGuest(how, 0, guestName);
        });
        ui.setGuest('waiting', 0, guestName);
      } else dropGuest();
    },
    nameGuest: (name) => (guestName = name)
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
  input.onAction((action, guest) => {
    if (action === 'ping' && !ui.capturesInput) {
      if (guest) return;
      const at = lastAim;
      net.send({ type: 'ping-world', x: at.x, y: at.y });
      return;
    }
    ui.handleAction(action, guest);
  });

  net.onGuest((message) => {
    if (message.type === 'draft') {
      ui.setDraft(message.draft, net.guestId);
      return;
    }
    if (message.type === 'error') {
      ui.showError(message.message);
      dropGuest();
      return;
    }
    if (message.type === 'welcome') guestName = message.room.players.find((p) => p.id === message.playerId)?.name ?? guestName;
    saveGuest(guestName, message.profile);
    if (input.guest) {
      ui.setGuest(input.guest.device, net.guestId, guestName, message.profile);
      return;
    }
    // The page was reloaded mid-game. Their seat was kept, but nobody has said yet what they are holding.
    if (message.type !== 'welcome') return;
    const { profile: theirs } = message;
    ui.showError(`${guestName}: press A on your controller, or Enter for the arrow keys, to carry on.`);
    input.awaitGuest((how) => {
      audio.ui('ready');
      ui.setGuest(how, net.guestId, guestName, theirs);
      if (room) ui.setRoom(room, localId);
    });
    ui.setGuest('waiting', net.guestId, guestName, theirs);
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
    if (input.guest) ui.setGuest(input.guest.device, net.guestId);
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

  const guestOrigin = { x: 0, y: 0 };
  const guestAssist = new Assist();
  function guestSample(): PlayerInput | null {
    const { guest } = input;
    if (!guest || !net.guestId) return null;
    const sample = guest.sample(guestOrigin);
    if (view && input.enabled) {
      // The arrow keys have nothing to aim with and no key left to attack with.
      const keys = guest.device === 'keys';
      guestAssist.apply(
        sample, { ...view, localId: net.guestId }, keys ? 'kbm' : 'gamepad', guest.aiming, keys || settings.autoFire, classIdOf(net.guestId)
      );
    }
    return sample;
  }

  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const playing = room?.phase === 'playing';
    input.enabled = playing && !ui.capturesInput;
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
      net.update(sample, now, playing ? guestSample() : null);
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
      const guest = net.guestId ? frame.snapshot.players.find((p) => p.id === net.guestId) : undefined;
      if (guest) {
        guestOrigin.x = guest.x;
        guestOrigin.y = guest.y;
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
      audio.setMuffled(frame.snapshot.paused || (me?.status !== 'alive' && guest?.status !== 'alive'));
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
      const guest = 'player' in e && e.player === net.guestId ? input.guest : null;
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
