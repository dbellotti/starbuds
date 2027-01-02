import { CLASS_COLORS, META_IDS, MUTATIONS, SKILL_NODES } from '@starbuds/shared';
import type { ClassId, ClientMessage, RoomState, Snapshot } from '@starbuds/shared';

import { DEFAULT_SETTINGS } from '../src/contracts';
import type { GameRenderer, InputSource, RenderFrame, Settings, UiActions } from '../src/contracts';
import { createInput } from '../src/input';
import { createUi } from '../src/ui';

import { BUILD, drafts, player, profile, room, snapshot, summary } from './fake';

/**
 * UI harness: /dev/ui.html?s=<scene>. Scenes are listed in `scenes` below; `flow` is a tiny fake game
 * that answers the UI's messages, for driving it end to end by keyboard.
 */
type Art = Pick<GameRenderer, 'portrait' | 'icon'>;

const params = new URLSearchParams(location.search);
const scene = params.get('s') ?? 'title';
const root = document.getElementById('app') as HTMLElement;
const log: ClientMessage[] = [];
let settings: Settings = { ...DEFAULT_SETTINGS };
if (!params.has('tips')) localStorage.setItem('starbuds.tips', JSON.stringify(['revive', 'ult', 'dash', 'rift', 'boss', 'move', 'shard', 'surge', 'secondary', 'build', 'auto']));

function placeholderArt(): Art {
  const draw = (seed: string, color: number, size: number, letter: string): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    let n = [...seed].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const rand = (): number => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296);
    const points = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2 + rand() * 0.5;
      const r = size * (0.3 + rand() * 0.17);
      return [size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r];
    });
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      g.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      g.beginPath();
      g.moveTo(size / 2, size * 0.45);
      g.lineTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
      g.fill();
      g.fillStyle = `rgb(20 16 31 / ${rand() * 0.45})`;
      g.fill();
    });
    g.fillStyle = '#f2e3c2';
    g.font = `${size * 0.34}px sans-serif`;
    g.textAlign = 'center';
    g.fillText(letter, size / 2, size * 0.6);
    return c;
  };
  const colorOf = (id: string): number => CLASS_COLORS[id.split('.')[0] as ClassId] ?? 0xc79a4b;
  const nameOf = (id: string): string => SKILL_NODES[id]?.name ?? MUTATIONS[id]?.name ?? id.split('.').at(-1) ?? id;
  return {
    portrait: (id, size) => draw(id, CLASS_COLORS[id], size, id[0].toUpperCase()),
    icon: (id, size) => draw(id, colorOf(id), size, nameOf(id)[0].toUpperCase())
  };
}

const blank = (c: HTMLCanvasElement): boolean => !c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0);

/** The creatures workstream's art when it exists, placeholders otherwise. */
async function loadArt(): Promise<Art> {
  const found = import.meta.glob<Record<string, unknown>>('../src/render/creatures/index.ts');
  const load = Object.values(found)[0];
  if (load && !params.has('plain')) {
    try {
      const module = await load();
      for (const value of Object.values(module)) {
        if (typeof value !== 'function') continue;
        let made: Partial<Art> | null = null;
        try {
          made = (value as () => Partial<Art> | null)();
        } catch {
          try {
            made = new (value as unknown as new () => Partial<Art>)();
          } catch {
            made = null;
          }
        }
        if (made && typeof made.icon === 'function' && typeof made.portrait === 'function') {
          const art = made as Art;
          art.portrait('hen', 48);
          return blank(art.icon('third-eye', 48)) ? { portrait: (id, size) => art.portrait(id, size), icon: placeholderArt().icon } : art;
        }
      }
    } catch (error) {
      console.warn('Creature art not usable yet', error);
    }
  }
  return placeholderArt();
}

function backdrop(): void {
  const c = document.createElement('canvas');
  c.className = 'game-canvas';
  root.append(c);
  input = createInput(c);
  input.onAction((action) => ui.handleAction(action));
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  c.width = innerWidth;
  c.height = innerHeight;
  const colors = scene.startsWith('title') || scene.startsWith('lobby') || scene === 'flow' ? ['#2b2a40', '#302d47', '#33304a', '#2f2b42'] : ['#4d6145', '#52663f', '#566745', '#495d42', '#5d6843'];
  const cell = innerHeight / 9;
  for (let y = 0; y < 10; y += 1) {
    for (let x = 0; x < 18; x += 1) {
      for (const flip of [0, 1]) {
        g.fillStyle = colors[(x * 7 + y * 13 + flip * 3 + ((x * y) % 5)) % colors.length];
        g.beginPath();
        g.moveTo((x + flip) * cell, (y + flip) * cell);
        g.lineTo((x + 1) * cell, y * cell);
        g.lineTo(x * cell, (y + 1) * cell);
        g.fill();
      }
    }
  }
}

const ui = createUi();
let frame: RenderFrame | null = null;
let current: RoomState | null = null;
let drafted = 0;
let input: InputSource;

function setRoom(next: RoomState | null): void {
  current = next;
  ui.setRoom(next, 1);
}

/** Just enough of a host to answer the UI. */
function reply(message: ClientMessage): void {
  log.push(message);
  if (!current) return;
  const me = current.players[0];
  const change = (patch: Partial<RoomState>, mine: Partial<typeof me> = {}): void =>
    setRoom({ ...(current as RoomState), ...patch, players: [{ ...me, ...mine }, ...(current as RoomState).players.slice(1)] });
  switch (message.type) {
    case 'pick-class': return change({}, { classId: message.classId });
    case 'set-night': return change({ night: message.night });
    case 'ready': return change({}, { ready: message.ready });
    case 'back-to-lobby': return change({ phase: 'lobby', summary: null }, { ready: false, build: [] });
    case 'start':
      change({ phase: 'playing' }, { build: [] });
      frame = { localId: 1, guestIds: [], crew: [], snapshot: snapshot('hunt', [player(1)]) };
      setTimeout(() => ui.setDraft({ ...drafts.skill, id: (drafted += 1) }), 300);
      return;
    case 'abandon': return change({ phase: 'summary', summary: summary(false, true) });
    case 'draft-pick':
      setTimeout(() => {
        const card = drafted % 2 === 1 ? drafts.skill.cards[message.index] : drafts.mutation.cards[message.index];
        change({}, { build: [...me.build, card.id] });
        ui.setDraft(drafted < 2 ? { ...drafts.mutation, id: (drafted += 1) } : null);
      }, 200);
      return;
    case 'draft-reroll':
      ui.setDraft({ ...drafts.epic, id: message.draftId });
      return;
    case 'buy-meta':
      profile.ranks[message.id] = (profile.ranks[message.id] ?? 0) + 1;
      profile.stardust -= 40;
      ui.setProfile({ ...profile });
      return;
    default:
  }
}

const actions: UiActions = {
  startSolo: () => setRoom(room(true, 'lobby', [])),
  createRoom: () => setRoom(room(false, 'lobby', [])),
  joinRoom: (_name, code) => setRoom({ ...room(false, 'lobby', []), code }),
  leave: () => {
    setRoom(null);
    ui.showTitle(null);
  },
  send: reply,
  changeSettings: (next) => ui.setSettings((settings = next)),
  sound: () => {},
  rate: () => {}
};

function show(name: string): void {
  const solo = !name.includes('coop');
  const mates = solo ? [] : [
    player(2, { hp: 101, maxHp: 140, shield: 30, level: 8 }), player(3, { status: 'downed', hp: 0, bleedout: 14, x: 1900, y: 1400 }),
    player(4, { status: 'dead', hp: 0 })
  ];
  const play = (snap: Snapshot): void => {
    setRoom(room(solo, 'playing'));
    frame = { localId: 1, guestIds: [], crew: [], snapshot: snap };
  };
  const me = player(1, { secondaryCd: 3.4, dashCharges: 1, dashMax: 2, dashCd: 0.8 });
  const [base, extra] = name.replace('-coop', '').split('.');
  switch (base) {
    case 'loading': ui.setLoading(0.63); return;
    case 'title': ui.showTitle(extra === 'join' ? 'MOTH' : null); return;
    case 'error': ui.showTitle(null); ui.showError('No room called MOTH. It may have wandered off.'); return;
    case 'flow': ui.showTitle(null); return;
    case 'lobby': setRoom(room(solo, 'lobby', [])); return;
    case 'silo': setRoom(room(true, 'lobby', [])); [...document.querySelectorAll<HTMLElement>('.silo-button')][0].click(); return;
    case 'settings': case 'howto': case 'news':
      ui.showTitle(null);
      document.querySelectorAll<HTMLElement>('.title-small .btn')[['settings', 'howto', 'news'].indexOf(base)].click();
      return;
    case 'hud': play(snapshot('hunt', [me, ...mates])); return;
    case 'ready': play(snapshot('hunt', [player(1, { ult: 1, hp: 22, shield: 0 }), ...mates])); return;
    case 'boss': play(snapshot('boss', [player(1, { shield: 34 }), ...mates], Number(extra ?? 2))); return;
    case 'callout': play(snapshot('hunt', [me, ...mates])); ui.handleEvents([{ type: 'downed', player: 3 }], 1); return;
    case 'cleared': play(snapshot('cleared', [me, ...mates])); return;
    case 'downed': play(snapshot('hunt', [player(1, { status: 'downed', hp: 0, bleedout: 17 }), ...mates])); return;
    case 'dead': play(snapshot('hunt', [player(1, { status: 'dead', hp: 0 }), ...mates])); return;
    case 'reconnecting': play(snapshot('hunt', [me, ...mates])); ui.setStatus('reconnecting'); return;
    case 'draft': play({ ...snapshot('hunt', [me, ...mates]), paused: solo }); ui.setDraft(drafts[(extra ?? 'skill') as keyof typeof drafts]); return;
    case 'pause': case 'build': play(snapshot('hunt', [me, ...mates])); ui.handleAction(base); return;
    case 'leave': play(snapshot('hunt', [me, ...mates])); ui.handleAction('pause'); [...document.querySelectorAll<HTMLElement>('.pause .btn')].at(-1)?.click(); return;
    case 'summary': setRoom({ ...room(solo, 'summary'), summary: summary(extra === 'win', solo) }); return;
    default: console.error(`No scene ${name}`);
  }
}

/** Average and worst cost of update() with everything moving. */
function measure(frames = 3000): { avg: number; p99: number; writes: number } {
  show('hud-coop');
  const times: number[] = [];
  const snap = snapshot('boss', [player(1), player(2), player(3, { status: 'downed', x: 2000 }), player(4)], 2);
  const f = { localId: 1, guestIds: [], crew: [], snapshot: snap };
  let writes = 0;
  const seen = new MutationObserver((list) => (writes += list.length));
  seen.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  const perf = { fps: 60, pingMs: 30, drawCalls: 40, kbps: 12 };
  for (let i = 0; i < frames; i += 1) {
    const me = snap.players[0];
    me.x += 2.5;
    me.hp = 60 + 50 * Math.sin(i / 20);
    me.xp = i % 160;
    me.ult = (i % 600) / 600;
    me.secondaryCd = 6 - (i % 360) / 60;
    snap.enemies[150].hp = 1 - i / frames;
    const start = performance.now();
    ui.update(f, perf);
    times.push(performance.now() - start);
  }
  writes += seen.takeRecords().length;
  for (let i = 0; i < 100; i += 1) ui.update(f, perf);
  seen.takeRecords();
  for (let i = 0; i < 1000; i += 1) ui.update(f, perf);
  const idle = seen.takeRecords().length;
  times.sort((a, b) => a - b);
  console.log(`idle writes over 1000 frames: ${idle}`);
  return { avg: times.reduce((a, b) => a + b, 0) / frames, p99: times[Math.floor(frames * 0.99)], writes: writes / frames };
}

async function boot(): Promise<void> {
  backdrop();
  const art = await loadArt();
  ui.mount(root, actions, art);
  ui.setSettings(settings);
  ui.setProfile(profile);
  show(scene);
  const loop = (): void => {
    requestAnimationFrame(loop);
    input.enabled = current?.phase === 'playing' && !ui.capturesInput;
    if (frame && current?.phase === 'playing') ui.update(frame, { fps: 60, pingMs: 34, drawCalls: 41, kbps: 11.2 });
  };
  loop();
  Object.assign(window, { ui, log, measure, show, harness: { META_IDS, BUILD, state: () => ({ room: current, captures: ui.capturesInput, settings }) }, ready: true });
}
void boot();
