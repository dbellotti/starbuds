/**
 * Dev-only page: drives the renderer with a scripted fake snapshot stream.
 *   ?stage=0..2  &seed=n  &mode=calm|fight|zones|shots|fx|stage|title|lobby|sim  &quality=low|medium|high
 *   mode=sim runs the real World with the bot: &class=hen|frog|bat|snake &from=hunt|boss|cleared &mortal
 *   &build=id,id*3,...&level=n gives every hero those cards; &skip=n runs n ticks unseen, &unseen=n runs up to tick n; &until=n freezes on tick n.
 *   &ui lays the real HUD over it, &together puts everybody on one screen; &hurt leaves the friends at 60%, 20% and down; &late gives
 *   everybody their whole tree.
 *   &at=spawn|boss|shard0|shard1|shard2|edge|x,y  &heroes=n
 */
import {
  CLASS_IDS, SHARD_RADIUS, SKILL_NODES, TICK_DT, emptyInput, generateLevel, type EnemyKind, type EnemySnap, type FxKind, type GameEvent, type PickupKind,
  type PlayerSnap, type ProjectileKind, type ProjectileSnap, type Snapshot, type ZoneKind, type ZoneSnap
} from '@starbuds/shared';

import { World } from '@starbuds/sim';

import { botInput } from '../../sim/src/bot';
import { takeCard } from '../../sim/src/drafts';
import { DEFAULT_SETTINGS, type Settings, type UiActions } from '../src/contracts';
import { createRenderer } from '../src/render';
import { createUi } from '../src/ui';

const q = new URLSearchParams(location.search);
const mode = q.get('mode') ?? 'fight';
const canvas = document.getElementById('c') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLDivElement;
const settings: Settings = { ...DEFAULT_SETTINGS, quality: (q.get('quality') ?? 'medium') as Settings['quality'] };
const renderer = createRenderer();

const SHOTS: ProjectileKind[] = [
  'bolt', 'thunderbolt', 'chick-bolt', 'egg', 'homing-egg', 'knife', 'boulder', 'meteor', 'herd', 'glob', 'junk', 'stone',
  'feather', 'straw', 'blade', 'bale', 'orb', 'shard'
];
const FRIENDLY_SHOTS = 9;
const ZONES: ZoneKind[] = [
  'warn-circle', 'warn-line', 'warn-cone', 'warn-ring', 'gravity', 'black-hole', 'dome', 'cracked', 'fire', 'poison', 'spores',
  'feather-wall', 'burning-row', 'beam', 'decoy', 'storm', 'time-bubble', 'corpse-bomb'
];
const HOSTILE_ZONES = new Set<ZoneKind>(['warn-circle', 'warn-line', 'warn-cone', 'warn-ring', 'poison', 'feather-wall', 'burning-row', 'beam']);
const FX: FxKind[] = [
  'bolt-hit', 'arc', 'thunder', 'egg-burst', 'meteor-impact', 'slam', 'spear', 'claw', 'dive', 'clone-strike', 'shockwave', 'nova',
  'explosion', 'feathers', 'summon', 'blink', 'howl', 'ward-break', 'taunt', 'boulder-impact', 'collapse', 'reflect', 'stone-ring'
];
const FOES: EnemyKind[] = ['crow', 'crow', 'crow', 'fox', 'weasel', 'skunk', 'hawk', 'raccoon', 'boar', 'moth', 'owl', 'husk'];
const PICKUPS: PickupKind[] = ['xp', 'xp-big', 'berry', 'chest', 'stardust'];

const stage = Number(q.get('stage') ?? 0);
const level = generateLevel(Number(q.get('seed') ?? 5), stage);
const spots: Record<string, { x: number; y: number }> = {
  spawn: level.spawn, boss: level.bossArena, shard0: level.shards[0], shard1: level.shards[1], shard2: level.shards[2],
  edge: { x: level.width * 16, y: 6.5 * 32 }, barn: { x: 0, y: 0 }
};
for (const kind of ['barn', 'mill', 'windmill', 'press', 'wreck-combine', 'wreck-silo', 'cart', 'bigtree', 'bigcrystal']) {
  const p = level.props.find((o) => o.kind === kind);
  if (p) spots[kind] = { x: p.x, y: p.y + 100 };
}
const water = level.tiles.reduce((s, t, i) => (t === 3 ? [s[0] + (i % level.width), s[1] + Math.floor(i / level.width), s[2] + 1] : s), [0, 0, 0]);
spots.water = { x: (water[0] / water[2]) * 32, y: (water[1] / water[2]) * 32 };
const given = q.get('at') ?? 'spawn';
const home = spots[given] ?? { x: Number(given.split(',')[0]), y: Number(given.split(',')[1]) };

function player(id: number, x: number, y: number): PlayerSnap {
  return {
    id, x, y, vx: 0, vy: 0, aim: 0, status: 'alive', action: 'none', actionT: 0, hp: 80, maxHp: 100, shield: 0, level: 5, xp: 3,
    xpNext: 10, secondaryCd: 0, secondaryCdMax: 5, dashCharges: 1, dashMax: 1, dashCd: 0, ult: id === 2 ? 1 : 0.4, revive: 0,
    bleedout: 0, invulnerable: false, ack: 0, moveSpeed: 150
  };
}

const shot = (id: number, kind: ProjectileKind, x: number, y: number, vx: number, vy: number): ProjectileSnap => ({
  id, kind, hostile: SHOTS.indexOf(kind) >= FRIENDLY_SHOTS, x, y, vx, vy, radius: ({ boulder: 13, meteor: 15, bale: 14, blade: 11, herd: 16 } as Record<string, number>)[kind] ?? 7,
  z: 0, owner: (id % 4) + 1
});
const zone = (id: number, kind: ZoneKind, hostile: boolean, x: number, y: number, t: number, life: number, owner = 1): ZoneSnap => {
  const line = kind === 'warn-line' || kind === 'feather-wall' || kind === 'burning-row' || kind === 'beam';
  return {
    id, kind, hostile, x, y, radius: 46, angle: 0.25, length: line || kind === 'warn-cone' ? 110 : 0,
    width: kind === 'warn-cone' ? 1.1 : kind === 'warn-ring' ? 18 : line ? 24 : 0, t, life, owner
  };
};

const snapshot: Snapshot = {
  tick: 0, paused: false,
  stage: {
    index: stage, phase: 'hunt', timer: 100, threat: 3, bossId: 0, rift: null,
    shards: level.shards.map((s) => ({ ...s, progress: 0, done: false, active: false }))
  },
  players: [], enemies: [], projectiles: [], zones: [], orbitals: [], pickups: [], events: []
};
const heroes = Number(q.get('heroes') ?? (mode === 'fight' ? 4 : 1));
for (let i = 0; i < heroes; i += 1) snapshot.players.push(player(i + 1, home.x + i * 34 - (heroes - 1) * 17, home.y + (i % 2) * 30));

const enemies: EnemySnap[] = [];
if (mode === 'fight') {
  for (let i = 0; i < Number(q.get('foes') ?? 110); i += 1) {
    const kind = FOES[i % FOES.length];
    enemies.push({
      id: 200 + i, kind, x: 0, y: 0, vx: 0, vy: 0, aim: 0, hp: 0.7, shield: 0, action: 'move', actionT: 0, awakened: i % 5 === 0,
      elite: i % 23 === 0, affixes: i % 23 === 0 ? ['storm'] : [], scale: 1, slowed: false, bleeds: 0, phase: 0
    });
  }
  snapshot.enemies = enemies;
  for (let i = 0; i < 60; i += 1) {
    const a = i * 2.4;
    snapshot.pickups.push({ id: 900 + i, kind: i < 52 ? 'xp' : PICKUPS[i % 5], x: home.x + Math.cos(a) * (60 + i * 4), y: home.y + Math.sin(a) * (50 + i * 3) });
  }
}

const labels: Array<{ el: HTMLElement; x: number; y: number }> = [];
function label(text: string, x: number, y: number): void {
  const el = document.createElement('div');
  el.className = 'tag';
  el.textContent = text;
  document.body.append(el);
  labels.push({ el, x, y });
}
const grid = (i: number, cols: number, dx: number, dy: number, rows: number): [number, number] => [
  home.x + ((i % cols) - (cols - 1) / 2) * dx, home.y + (Math.floor(i / cols) - (rows - 1) / 2) * dy
];

let clock = 0;
let nextEvent = 0;
const events: GameEvent[] = [];

function script(dt: number): void {
  clock += dt;
  events.length = 0;
  const me = snapshot.players[0];
  if (mode === 'shots') {
    snapshot.projectiles = SHOTS.map((kind, i) => {
      const [x, y] = grid(i, 6, 105, 100, 3);
      const p = shot(10 + i, kind, x + 20, y, kind === 'meteor' ? 0 : 220, 0);
      p.z = kind === 'meteor' ? 30 : 0;
      return p;
    });
  } else if (mode === 'zones') {
    snapshot.zones = ZONES.map((kind, i) => {
      const [x, y] = grid(i, 6, 118, 128, 3);
      const z = zone(10 + i, kind, HOSTILE_ZONES.has(kind) !== q.has('flip'), x, y, 0.2 + ((clock * 0.6) % 1) * 1.6, 2, (i % 4) + 1);
      if (z.length > 0) z.x -= 52;
      return z;
    });
  } else if (mode === 'fx') {
    if (clock > nextEvent) {
      nextEvent = clock + 0.62;
      FX.forEach((fx, i) => {
        const [x, y] = grid(i, 6, 115, 100, 4);
        events.push({ type: 'fx', fx, x, y, x2: x + 38, y2: y + 6, radius: 42, owner: ['howl', 'summon', 'explosion', 'stone-ring', 'feathers'].includes(fx) ? 0 : (i % 4) + 1 });
      });
    }
  } else if (mode === 'stage') {
    snapshot.stage.shards = [
      { x: home.x - 210, y: home.y + 20, progress: 0, done: false, active: false },
      { x: home.x, y: home.y - 40, progress: (clock * 0.2) % 1, done: false, active: true },
      { x: home.x + 180, y: home.y - 110, progress: 1, done: true, active: false }
    ];
    snapshot.stage.rift = { x: home.x + 210, y: home.y + 70, progress: 0.4 };
    snapshot.orbitals = (['chick', 'chick', 'boulder', 'satellite'] as const).map((kind, i) => {
      const [a, r] = [clock * 1.7 + i * 1.6, [34, 34, 56, 76][i]];
      return { id: 60 + i, kind, owner: 1, x: home.x - 70 + Math.cos(a) * r, y: home.y + 40 + Math.sin(a) * r };
    });
    snapshot.pickups = PICKUPS.map((kind, i) => ({ id: i + 3, kind, x: home.x - 120 + i * 45, y: home.y + 110 }));
    me.x = home.x - 70;
    me.y = home.y + 40;
    if (clock > nextEvent) {
      nextEvent = clock + 1.4;
      events.push({ type: 'ping', player: 1, x: home.x + 80, y: home.y + 130 }, { type: 'level-up', player: 1, level: 3 }, { type: 'heal', player: 1, amount: 12 });
    }
  } else if (mode === 'fight') fight(dt);
}

function fight(dt: number): void {
  enemies.forEach((e, i) => {
    const a = i * 2.399 + clock * 0.12 * (i % 2 ? 1 : -1);
    const d = 75 + ((i * 37) % 270) + Math.sin(clock + i) * 12;
    const x = home.x + Math.cos(a) * d * 1.25;
    const y = home.y + Math.sin(a) * d * 0.85;
    e.vx = (x - e.x) / Math.max(dt, 0.001);
    e.vy = (y - e.y) / Math.max(dt, 0.001);
    e.x = x;
    e.y = y;
    e.aim = Math.atan2(home.y - y, home.x - x);
    e.action = i % 9 === 0 ? 'windup' : 'move';
    e.actionT = (clock + i) % 0.8;
  });
  const list: ProjectileSnap[] = [];
  for (let i = 0; i < 64; i += 1) {
    const kind = SHOTS[i % SHOTS.length];
    const life = (clock * 0.9 + i * 0.137) % 1;
    const a = i * 1.93;
    const hostile = i % SHOTS.length >= FRIENDLY_SHOTS;
    const d = hostile ? 330 - life * 300 : 20 + life * 280;
    const s = hostile ? -1 : 1;
    const p = shot(1000 + i + Math.floor(clock * 0.9 + i * 0.137) * 64, kind, home.x + Math.cos(a) * d, home.y + Math.sin(a) * d * 0.8, Math.cos(a) * 300 * s, Math.sin(a) * 240 * s);
    p.owner = (i % 4) + 1;
    if (kind === 'meteor') {
      p.z = (1 - life) * 260;
      p.vx = p.vy = 0;
    }
    list.push(p);
  }
  snapshot.projectiles = list;
  const at = (i: number): [number, number] => [home.x + Math.cos(i * 2.1) * (110 + i * 9), home.y + Math.sin(i * 2.1) * (80 + i * 6)];
  snapshot.zones = ZONES.filter((k) => k !== 'black-hole' || clock % 8 > 4).map((kind, i) => {
    const [x, y] = at(i);
    return zone(3000 + i, kind, HOSTILE_ZONES.has(kind), x, y, (clock * 0.8 + i * 0.13) % 1.6, 1.6, (i % 4) + 1);
  });
  if (clock > nextEvent) {
    nextEvent = clock + 0.05;
    const n = Number(q.get('events') ?? 8);
    for (let i = 0; i < n; i += 1) {
      const e = enemies[Math.floor(Math.random() * enemies.length)];
      if (!e) break;
      const source = 1 + (i % 4);
      events.push({ type: 'hit', target: e.id, x: e.x, y: e.y, amount: 5 + Math.random() * 90, crit: Math.random() < 0.15, source });
      if (Math.random() < 0.35) events.push({ type: 'fx', fx: FX[Math.floor(Math.random() * FX.length)], x: e.x, y: e.y, x2: e.x + 40, y2: e.y + 20, radius: 40, owner: source });
      if (Math.random() < 0.12) events.push({ type: 'kill', kind: e.kind, x: e.x, y: e.y, elite: false, awakened: e.awakened, source });
    }
    if (Math.random() < 0.05) events.push({ type: 'hurt', player: 1, amount: 9, x: home.x, y: home.y });
  }
}

const js: number[] = [];
const report = window as unknown as { __stats: () => object; __ready: boolean };

let world: World | null = null;
/** One real tick. The harness hero cannot die, so a boss can be watched for as long as it takes. */
function simTick(): void {
  if (!world) return;
  const w = world;
  // Nobody walks into an open rift: it is there to be looked at.
  const hold = q.get('from') === 'cleared' && w.stage.rift !== null;
  for (const p of w.players) {
    w.setInput(p.id, hold ? emptyInput() : botInput(w, p.id));
    if (!q.has('mortal')) p.hp = p.stats.maxHp * (q.has('hurt') ? [1, 0.6, 0.2, 1][p.id - 1] : 1);
  }
  const last = w.players[3];
  if (q.has('hurt') && last) Object.assign(last, { status: 'downed', hp: 0, bleedout: 14 });
  w.step();
}

function openSim(): World {
  const from = q.get('from') ?? 'hunt';
  const n = Number(q.get('heroes') ?? 1);
  const first = Math.max(0, CLASS_IDS.indexOf((q.get('class') ?? 'hen') as (typeof CLASS_IDS)[number]));
  const w = new World({
    seed: Number(q.get('seed') ?? 5), night: 1, solo: n === 1, startStage: stage,
    players: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'bot', classId: CLASS_IDS[(first + i) % 4], ranks: {}, screen: q.has('together') ? 99 : 0 }))
  });
  world = w;
  for (const p of w.players) {
    p.level = Number(q.get('level') ?? p.level);
    if (q.has('late')) for (const id of Object.keys(SKILL_NODES)) if (id.startsWith(p.classId)) takeCard(w, p, id);
    for (const card of q.get('build')?.split(',') ?? []) {
      const [id, times] = card.split('*');
      for (let i = 0; i < Number(times ?? 1); i += 1) takeCard(w, p, id);
    }
  }
  if (from !== 'hunt') {
    while (w.stage.phase === 'intro') simTick();
    for (const s of w.stage.shards) s.done = true;
    for (const p of w.players) [p.x, p.y] = [w.level.bossArena.x + p.id * 24, w.level.bossArena.y + 150];
    simTick();
  }
  if (from === 'cleared') {
    for (let i = 0; i < 40000 && !w.stage.rift; i += 1) {
      const boss = w.enemy(w.stage.bossId);
      if (boss) boss.hp = Math.min(boss.hp, 5);
      simTick();
    }
    for (const p of w.players) p.x = (w.stage.rift?.x ?? p.x) - 60 - p.id * 40;
  }
  for (let i = 0; i < Number(q.get('skip') ?? 0); i += 1) simTick();
  while (w.tick < Number(q.get('unseen') ?? 0)) simTick();
  w.takeEvents();
  return w;
}

async function main(): Promise<void> {
  const began = performance.now();
  const marks: Array<[number, number]> = [];
  Object.assign(window, { __marks: marks });
  await renderer.init(canvas, settings, (p) => marks.push([Math.round(performance.now()), Math.round(p * 100)]));
  const booted = performance.now();
  marks.push([Math.round(booted), 100]);
  renderer.setPlayers(CLASS_IDS.map((classId, i) => ({ id: i + 1, classId, name: classId })));
  if (mode === 'sim') {
    const w = openSim();
    renderer.setPlayers(w.players.map((p) => ({ id: p.id, classId: p.classId, name: p.name, build: p.buildOrder })));
    renderer.loadLevel(w.level);
  } else if (mode !== 'title' && mode !== 'lobby') renderer.loadLevel(level);
  const ui = q.has('ui') && world ? createUi() : null;
  if (ui && world) {
    const root = document.createElement('div');
    document.body.append(root);
    const nothing = (): void => {};
    ui.mount(root, {
      startSolo: nothing, createRoom: nothing, joinRoom: nothing, leave: nothing, send: nothing, changeSettings: nothing, sound: nothing, rate: nothing,
      guest: nothing, nameGuest: nothing
    } as unknown as UiActions, renderer);
    ui.setSettings(settings);
    ui.setRoom({
      code: 'MOTH', phase: 'playing', solo: false, night: 1, together: q.has('together'), summary: null,
      players: world.players.map((p) => ({ id: p.id, name: ['Sam', 'Robin', 'Pip', 'Kit'][p.id - 1], classId: p.classId, ready: true, connected: true, isHost: p.id === 1, couch: 0, build: [...p.buildOrder] }))
    }, 1);
  }
  const loaded = performance.now();
  addEventListener('resize', () => renderer.resize());
  if (mode === 'shots') SHOTS.forEach((k, i) => label(k, ...grid(i, 6, 105, 100, 3)));
  if (mode === 'zones') ZONES.forEach((k, i) => label(k, ...grid(i, 6, 118, 128, 3)));
  if (mode === 'fx') FX.forEach((k, i) => label(k, ...grid(i, 6, 115, 100, 4)));
  if (mode === 'lobby') renderer.setPlayers([{ id: 1, classId: 'frog', name: 'x' }]);

  // Software GL is slow, so the script runs on its own fixed clock rather than on wall time.
  const step = (dt: number): void => {
    if (mode === 'title' || mode === 'lobby') renderer.renderMenu(dt, mode);
    else if (world) {
      if (world.tick >= Number(q.get('until') ?? Infinity)) {
        report.__frozen = true;
        return;
      }
      const version = world.levelVersion;
      simTick();
      if (world.levelVersion !== version) renderer.loadLevel(world.level);
      const real = world.takeEvents();
      renderer.handleEvents(real, 1);
      const frame = { snapshot: world.snapshot(real), localId: 1, guestIds: [], crew: q.has('together') ? world.players.map((p) => p.id) : [] };
      renderer.render(frame, TICK_DT);
      ui?.update(frame, { fps: 60, pingMs: 40, drawCalls: 0, kbps: 0 });
    }
    else {
      script(dt);
      renderer.handleEvents(events, 1);
      renderer.render({ snapshot, localId: 1, guestIds: [], crew: [] }, dt);
    }
  };
  let frames = 0;
  const loop = (): void => {
    step(1 / 30);
    frames += 1;
    js.push((renderer.stats as unknown as { worldMs: number }).worldMs);
    if (!ui) hud.textContent = JSON.stringify(renderer.stats);
    if (frames === 40) {
      placeLabels();
      report.__ready = true;
    }
    requestAnimationFrame(loop);
  };
  (window as unknown as { __renderer: unknown }).__renderer = renderer;
  Object.assign(window, { __world: world, __tick: simTick });
  report.__stats = () => ({ ...renderer.stats, boot: booted - began, load: loaded - booted, frames });
  requestAnimationFrame(loop);
  void SHARD_RADIUS;
}

/** Inverts toWorld by search: labels are a debugging aid, not worth a public project(). */
function placeLabels(): void {
  const [w, h] = [innerWidth, innerHeight];
  for (const l of labels) {
    let [sx, sy] = [w / 2, h / 2];
    for (let i = 0; i < 12; i += 1) {
      const p = renderer.toWorld(sx, sy);
      const k = h / 420;
      sx += (l.x - p.x) * k;
      sy += (l.y + 44 - p.y) * k * 0.8;
    }
    l.el.style.left = `${sx}px`;
    l.el.style.top = `${sy}px`;
  }
}

void main();
