/**
 * Creature harness (not shipped). Open /dev/creatures.html?view=...
 *   turn&kinds=hen,frog      turntable: 5 angles per kind, plus the in-game camera angle
 *   faces&kinds=hen,fox    eight headings through the real game camera at real size (px=2 doubles it)
 *   anim&kind=hen&act=primary  animation strip
 *   crowd                    160 enemies + 4 heroes, live, with timings in window.result
 *   portraits | icons
 *   appicon&size=512         the home screen icon; saved as public/icon-512.png and icon-192.png
 */
import {
  CLASS_IDS, CLASSES, ENEMIES, META_IDS, MUTATION_IDS, SKILL_NODES,
  type AffixId, type ClassId, type EnemyAction, type EnemyKind, type EnemySnap, type PlayerAction, type PlayerSnap, type Snapshot
} from '@starbuds/shared';
import * as THREE from 'three';

import { Creatures } from '../src/render/creatures';

declare global {
  interface Window { result?: Record<string, unknown> }
}

const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'turn';
const isHero = (k: string): k is ClassId => (CLASS_IDS as readonly string[]).includes(k);

const player = (id: number, over: Partial<PlayerSnap>): PlayerSnap => ({
  id, x: 0, y: 0, vx: 0, vy: 0, aim: 0, status: 'alive', action: 'none', actionT: 0, hp: 100, maxHp: 100, shield: 0, level: 1,
  xp: 0, xpNext: 1, secondaryCd: 0, secondaryCdMax: 1, dashCharges: 1, dashMax: 1, dashCd: 0, ult: 0, revive: 0, bleedout: 0,
  invulnerable: false, ack: 0, moveSpeed: 150, ...over
});
const enemy = (id: number, kind: EnemyKind, over: Partial<EnemySnap>): EnemySnap => ({
  id, kind, x: 0, y: 0, vx: 0, vy: 0, aim: 0, hp: 1, shield: 0, action: 'idle', actionT: 0, awakened: false, elite: false,
  affixes: [], scale: 1, slowed: false, bleeds: 0, phase: 0, ...over
});
const world = (players: PlayerSnap[], enemies: EnemySnap[]): Snapshot => ({
  tick: 0, paused: false, stage: { index: 0, phase: 'hunt', timer: 0, threat: 0, shards: [], rift: null, bossId: 0 },
  players, enemies, projectiles: [], zones: [], orbitals: [], pickups: [], events: []
});

function stage(width: number, height: number) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(Number(q.get('bg') ?? 0x3a3044));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshBasicMaterial({ color: Number(q.get('ground') ?? 0x4a4a3e) }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const t0 = performance.now();
  const creatures = new Creatures((q.get('quality') ?? 'high') as 'low' | 'medium' | 'high');
  creatures.describe('hen');
  const buildMs = performance.now() - t0;
  scene.add(creatures.group);
  return { renderer, scene, creatures, buildMs, ground };
}

/** Runs the animation clock so springs, dissolves and paces settle, then leaves the last frame posed. */
function settle(c: Creatures, at: (t: number) => Snapshot, camera: THREE.Camera, seconds: number, classOf: (id: number) => ClassId): void {
  const n = Math.max(1, Math.round(seconds * 60));
  for (let i = 1; i <= n; i++) c.update({ snapshot: at((i / n) * seconds), localId: 1, guestIds: [], crew: [] }, classOf, 1 / 60, camera);
}

function gameCamera(aspect: number, viewHeight: number, x: number, z: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(28, aspect, 10, 4000);
  const pitch = (55 * Math.PI) / 180;
  const d = viewHeight / 2 / Math.tan((14 * Math.PI) / 180);
  camera.position.set(x, Math.sin(pitch) * d, z + Math.cos(pitch) * d);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  return camera;
}

function cells(
  s: ReturnType<typeof stage>, columns: number, rows: number, cell: number,
  draw: (column: number, row: number) => THREE.Camera
): void {
  s.renderer.autoClear = false;
  s.renderer.clear();
  s.renderer.setScissorTest(true);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const camera = draw(c, r);
      s.renderer.setViewport(c * cell, (rows - 1 - r) * cell, cell, cell);
      s.renderer.setScissor(c * cell, (rows - 1 - r) * cell, cell, cell);
      s.renderer.clear();
      s.renderer.render(s.scene, camera);
    }
  }
}

function sideCamera(span: number, focus: number, elevation: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(20, 1, 5, 3000);
  const d = span / 2 / Math.tan((10 * Math.PI) / 180);
  camera.position.set(0, focus + Math.sin(elevation) * d, Math.cos(elevation) * d);
  camera.lookAt(0, focus, 0);
  camera.updateMatrixWorld();
  return camera;
}

const extras = (): Partial<EnemySnap> => ({
  awakened: q.has('awake'), elite: q.has('elite'), affixes: q.has('elite') ? [(q.get('elite') || 'storm') as AffixId] : [],
  phase: Number(q.get('phase') ?? 0), slowed: q.has('slowed'), bleeds: Number(q.get('bleeds') ?? 0), shield: q.has('shield') ? 1 : 0, hp: Number(q.get('hp') ?? 1)
});
const kindSpan = (k: string) => (isHero(k) ? 66 : k === 'heart' ? 190 : k === 'harvester' ? 170 : k === 'howler' ? 130 : k === 'boar' || k === 'husk' ? 76 : 56) * Number(q.get('zoom') ?? 1);

function turntable(): void {
  const kinds = (q.get('kinds') ?? CLASS_IDS.join(',')).split(',');
  const cell = Number(q.get('cell') ?? 260);
  // Camera looks along -Z; an aim of +90 degrees faces it.
  const angles = q.has('angles') ? q.get('angles')!.split(',').map(Number) : [Math.PI / 2, Math.PI / 2 - 0.75, 0, -Math.PI / 2 + 0.6, -Math.PI / 2];
  const s = stage(cell * (angles.length + 2), cell * kinds.length);
  cells(s, angles.length + 2, kinds.length, cell, (c, r) => {
    const kind = kinds[r];
    const game = c >= angles.length;
    const aim = game ? (c === angles.length ? 0.9 : -2.2) : angles[c];
    const span = kindSpan(kind);
    const camera = game ? gameCamera(1, span * 1.25, 0, -span * 0.18) : sideCamera(span, span * 0.42, 0.2);
    const over = extras();
    settle(s.creatures, () => world(
      isHero(kind) ? [player(1, { aim })] : [], isHero(kind) ? [] : [enemy(1000 + r * 10 + c, kind as EnemyKind, { aim, ...over })]
    ), camera, 0.8, () => (isHero(kind) ? kind : 'hen'));
    return camera;
  });
  window.result = { buildMs: s.buildMs };
}

/** What the player actually sees: the game camera's true distance and pixel scale, one row per kind. */
function faces(): void {
  const kinds = (q.get('kinds') ?? [...CLASS_IDS, ...Object.keys(ENEMIES)].join(',')).split(',');
  const cell = Number(q.get('cell') ?? 136) * Number(q.get('px') ?? 1);
  const span = Number(q.get('cell') ?? 136) / 2.25;
  const focus = -span * 0.32;
  const act = q.get('act');
  const s = stage(cell * 8, cell * kinds.length);
  cells(s, 8, kinds.length, cell, (c, r) => {
    const kind = kinds[r];
    const aim = Math.PI / 2 + (c * Math.PI) / 4;
    const camera = gameCamera(1, 400, 0, focus);
    camera.fov = (Math.atan(span / 2 / camera.position.distanceTo(new THREE.Vector3(0, 0, focus))) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    settle(s.creatures, (t) => world(
      isHero(kind) ? [player(1, { aim })] : [],
      isHero(kind) ? [] : [enemy(1000 + r * 10 + c, kind as EnemyKind, { aim, action: (act ?? 'idle') as EnemyAction, actionT: act ? t : 0, ...extras() })]
    ), camera, Number(q.get('at') ?? 0.8), () => (isHero(kind) ? kind : 'hen'));
    return camera;
  });
}

function strip(): void {
  const kind = q.get('kind') ?? 'hen';
  const act = (q.get('act') ?? 'move') as string;
  const frames = Number(q.get('frames') ?? 8);
  const length = Number(q.get('length') ?? 0.5);
  const cell = Number(q.get('cell') ?? 220);
  const aims = (q.get('aims') ?? '0.9').split(',').map(Number);
  const s = stage(cell * frames, cell * aims.length);
  const combo = Number(q.get('combo') ?? 0);
  cells(s, frames, aims.length, cell, (c, r) => {
    const t = (c / Math.max(1, frames - 1)) * length;
    const aim = aims[r];
    const span = kindSpan(kind);
    const camera = q.has('side') ? sideCamera(span, span * 0.42, 0.2) : gameCamera(1, span * 1.2, 0, -span * 0.15);
    const moving = act === 'move' || act === 'dash';
    const speed = (isHero(kind) ? CLASSES[kind].moveSpeed : ENEMIES[kind as EnemyKind].speed) * (act === 'dash' ? 3 : 1);
    const v = moving ? { vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed } : {};
    const id = 5000 + r * 100 + c;
    const snap = (tt: number): Snapshot => {
      const lead = tt < 0.8;
      const actionT = lead ? 0 : tt - 0.8;
      if (isHero(kind)) {
        const status = act === 'downed' && !lead ? 'downed' : 'alive';
        const action = (lead || act === 'move' || act === 'downed' ? 'none' : act) as PlayerAction;
        return world([player(id, { aim, action, actionT, status, ...(lead && act === 'dash' ? {} : v) })], []);
      }
      const action = (lead && !moving ? 'idle' : act) as EnemyAction;
      return world([], [enemy(id, kind as EnemyKind, { aim, action, actionT, ...v, ...extras() })]);
    };
    if (isHero(kind)) {
      s.creatures.update({ snapshot: snap(0), localId: 1, guestIds: [], crew: [] }, () => kind, 1 / 60, camera);
      s.creatures.handleEvent({ type: 'cast', player: id, ability: 'primary', combo });
    }
    settle(s.creatures, snap, camera, 0.8 + t + 0.001, () => (isHero(kind) ? kind : 'hen'));
    return camera;
  });
}

/** Clementine in front of a meteor facet, with room for launchers that crop to a circle. */
function appIcon(c: Creatures, size: number): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  const g = el.getContext('2d') as CanvasRenderingContext2D;
  const shape = (color: string, points: number[]): void => {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < points.length; i += 2) g.lineTo(points[i] * size, points[i + 1] * size);
    g.fill();
  };
  shape('#14101f', [0, 0, 1, 0, 1, 1, 0, 1]);
  shape('#251f3e', [0, 0, 0.62, 0, 0.3, 1, 0, 1]);
  shape('#1c6f78', [0.5, 0.06, 0.9, 0.28, 0.9, 0.72, 0.5, 0.94, 0.1, 0.72, 0.1, 0.28]);
  shape('#2ba6a4', [0.5, 0.06, 0.5, 0.94, 0.1, 0.72, 0.1, 0.28]);
  shape('#4ff2e0', [0.5, 0.06, 0.32, 0.4, 0.1, 0.28]);
  const hero = size * 0.88;
  g.drawImage(c.portrait('hen', Math.round(hero)), (size - hero) / 2, size - hero, hero, hero);
  return el;
}

/** Longest single block of the thread while everything is built and the portraits are drawn. */
async function warm(): Promise<void> {
  const c = new Creatures('low');
  const steps: number[] = [];
  let last = performance.now();
  const t0 = last;
  await c.warmup((p) => {
    steps.push(Math.round(performance.now() - last));
    last = performance.now();
    document.title = p.toFixed(2);
  });
  const t1 = performance.now();
  c.portrait('hen', 100);
  window.result = { totalMs: t1 - t0, longestMs: Math.max(...steps), steps, portraitAfterMs: performance.now() - t1 };
  document.body.dataset.done = '1';
}

function crowd(): void {
  const width = 1600, height = 900;
  const s = stage(width, height);
  const camera = gameCamera(width / height, Number(q.get('height') ?? 400), 0, 0);
  const kinds = (q.get('kinds')?.split(',') ?? Object.keys(ENEMIES).filter((k) => !['harvester', 'heart'].includes(k))) as EnemyKind[];
  const count = Number(q.get('count') ?? 160);
  const enemies = Array.from({ length: count }, (_, i) => {
    const kind = kinds[i % kinds.length];
    const a = i * 2.39996;
    const r = 70 + Math.sqrt(i) * 19;
    const elite = i % 23 === 5 && kind !== 'howler';
    return enemy(100 + i, i > 12 && kind === 'howler' ? 'crow' : kind, {
      x: Math.cos(a) * r * 1.35, y: Math.sin(a) * r * 0.85, awakened: i % 5 === 1, elite, affixes: elite ? [(['storm', 'warded', 'leech', 'volatile', 'blink', 'splitting'] as const)[i % 6]] : [],
      scale: elite ? 1.35 : 1, hp: elite ? 0.6 : 1, slowed: i % 29 === 0, bleeds: i % 31 === 3 ? 1 + (i % 5) : 0,
      action: i % 17 === 4 ? 'windup' : i % 13 === 2 ? 'hidden' : 'move'
    });
  });
  const players = CLASS_IDS.map((_, i) => player(i + 1, { x: (i - 1.5) * 42, y: 8 * (i % 2), ult: i === 0 ? 1 : 0 }));
  const step = (t: number): Snapshot => {
    for (const e of enemies) {
      e.aim = Math.atan2(-e.y, -e.x);
      const v = ENEMIES[e.kind].speed * (e.action === 'move' ? 1 : 0);
      e.vx = Math.cos(e.aim) * v;
      e.vy = Math.sin(e.aim) * v;
      e.actionT = t % 0.6;
    }
    players.forEach((p, i) => {
      p.aim = 1.2 + i * 0.35;
      p.action = 'primary';
      p.actionT = t % 0.36;
    });
    return world(players, enemies);
  };
  const classOf = (id: number): ClassId => CLASS_IDS[id - 1];
  const times: number[] = [];
  let cost = 0;
  for (let i = 0; i < 400; i++) {
    const snapshot = step(i / 60);
    s.creatures.update({ snapshot, localId: 1, guestIds: [], crew: [] }, classOf, 1 / 60, camera);
    if (i > 100) times.push(s.creatures.stats.ms);
  }
  if (q.has('kill')) {
    for (const e of enemies.slice(0, 60)) s.creatures.handleEvent({ type: 'kill', kind: e.kind, x: e.x, y: e.y, elite: e.elite, awakened: e.awakened, source: 1 });
    for (let i = 0; i < 9; i++) s.creatures.update({ snapshot: world(players, enemies.slice(60)), localId: 1, guestIds: [], crew: [] }, classOf, 1 / 60, camera);
  }
  s.ground.visible = q.get('ground') !== 'off';
  const t0 = performance.now();
  s.renderer.render(s.scene, camera);
  cost = performance.now() - t0;
  times.sort((a, b) => a - b);
  window.result = {
    buildMs: s.buildMs, medianMs: times[times.length >> 1], p95Ms: times[Math.floor(times.length * 0.95)], firstRenderMs: cost,
    drawn: s.creatures.stats.drawn, drawCallsWithGround: s.renderer.info.render.calls, triangles: s.renderer.info.render.triangles,
    perKind: Object.fromEntries([...CLASS_IDS, ...Object.keys(ENEMIES)].map((k) => [k, s.creatures.describe(k as ClassId | EnemyKind)]))
  };
}

function sheet(items: Array<[string, HTMLCanvasElement]>): void {
  const root = document.createElement('div');
  root.id = 'sheet';
  for (const [name, canvas] of items) {
    const f = document.createElement('figure');
    const c = document.createElement('figcaption');
    c.textContent = name;
    f.append(canvas, c);
    root.append(f);
  }
  document.body.append(root);
}

if (view === 'turn') turntable();
else if (view === 'faces') faces();
else if (view === 'warmup') void warm();
else if (view === 'anim') strip();
else if (view === 'crowd') crowd();
else {
  const c = new Creatures('high');
  const size = Number(q.get('size') ?? (view === 'icons' ? 96 : 380));
  const t0 = performance.now();
  if (view === 'appicon') document.body.replaceChildren(appIcon(c, size));
  else if (view === 'portraits') sheet(CLASS_IDS.flatMap((id) => [[id, c.portrait(id, size)], [`${id} small`, c.portrait(id, 72)]] as Array<[string, HTMLCanvasElement]>));
  else {
    const all = [
      ...CLASS_IDS.flatMap((id) => ['primary', 'secondary', 'dash', 'ultimate'].map((a) => `${id}.${a}`)),
      ...Object.keys(SKILL_NODES), ...MUTATION_IDS, ...META_IDS
    ];
    const label = (id: string): string => {
      const [cls, ability] = id.split('.');
      const node = SKILL_NODES[id];
      if (node) return `${id} ${node.name}`;
      if (isHero(cls)) return `${id} ${CLASSES[cls][ability as 'primary'].name}`;
      return id;
    };
    const part = q.get('part');
    const shown = part ? all.slice(...(part.split('-').map(Number) as [number, number])) : all;
    sheet(shown.map((id) => [label(id), c.icon(id, size)]));
  }
  window.result = { ms: performance.now() - t0 };
}
document.body.dataset.ready = '1';
