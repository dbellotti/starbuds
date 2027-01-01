import * as THREE from 'three';

import { CLASS_IDS, SHARD_RADIUS, type ClassId, type PlayerSnap, type Snapshot } from '@starbuds/shared';

import type { RenderFrame } from '../contracts';
import { Shape } from './decals';
import { Facets, type V3 } from './facets';
import { createShadowMaterial, shared } from './materials';
import { CLASS_RGB, METEOR, METEOR_TINTS, PALETTES, WARM, rgb, type Palette, type Rgb } from './palette';
import { Mote } from './particles';
import { propArt } from './props';
import { drawShard } from './scenery';
import { rand, trickle, type Brush } from './stage';

export type MenuScene = 'title' | 'lobby';

const ICE = rgb(METEOR);
/** Compass bearing (from the camera) of the thing glowing behind the barn. */
const IMPACT: V3 = [150, 0, -820];

const TITLE: Palette = {
  ...PALETTES.farm, fog: rgb(0x3a2a4a), sky: [0.52, 0.48, 0.72], bounce: [0.3, 0.24, 0.36], key: [0.72, 0.44, 0.3]
};
const LOBBY: Palette = { ...PALETTES.crater, fog: rgb(0x120f1c), sky: [0.52, 0.52, 0.78] };

/** Where each hero faces on the title (camera is at +pi/2), and how far they turn to look at the crash. */
const STANCES = [1.0, 1.4, 1.72, 2.3];
const GLANCE = [-0.75, -0.8, 0.85, 0.8];

const smooth = (k: number): number => k * k * (3 - 2 * k);

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

const hex = (c: Rgb): number => (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255);

/** Faceted sky: rose at the hills, indigo above, and a cold bloom where the meteor lies. */
function sky(f: Facets): void {
  const bands = [rgb(0xb5654f), rgb(0x94506a), rgb(0x5d3c6e), rgb(0x352c55), rgb(0x1f1d3a), rgb(0x161529)];
  const heights = [-60, 70, 150, 250, 390, 580, 900, 1500];
  const n = 46;
  const at = (i: number, j: number): V3 => {
    const a = Math.PI + (i / n) * Math.PI + (((i * 7919 + j * 104729) % 17) / 17 - 0.5) * 0.05;
    return [Math.cos(a) * 2000, heights[j] + (((i * 31 + j * 57) % 13) / 13 - 0.5) * 46, Math.sin(a) * 2000];
  };
  f.glow = 1;
  f.cast = false;
  f.vary = 0.35;
  for (let j = 0; j + 1 < heights.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      for (const t of [[p[0], p[1], p[2]], [p[0], p[2], p[3]]]) {
        const y = (t[0][1] + t[1][1] + t[2][1]) / 3;
        const x = (t[0][0] + t[1][0] + t[2][0]) / 3;
        const k = Math.max(0, Math.min(4.99, y / 150));
        let c = mix(bands[Math.floor(k)], bands[Math.floor(k) + 1], k % 1);
        const d = Math.hypot((x - 370) * 0.8, y - 60) / 620;
        c = mix(c, rgb(0x9db4ff), 0.75 * Math.max(0, 1 - d) ** 1.6);
        f.tri(t[0], t[1], t[2], hex(c), [0, y * 20, -9000]);
      }
    }
  }
  // Stars are square, like every other spark in this world.
  for (let i = 0; i < 150; i += 1) {
    const a = Math.PI * (1.03 + 0.94 * f.rnd());
    const y = 330 + f.rnd() * 800;
    const s = 1.6 + f.rnd() * f.rnd() * 5;
    const [x, z] = [Math.cos(a) * 1900, Math.sin(a) * 1900];
    f.quad([x - s, y, z], [x, y - s, z], [x + s, y, z], [x, y + s, z], [0xf2e3c2, 0xcfd8ff, 0xffffff], [x, y, -9000]);
  }
}

function hills(f: Facets): void {
  f.cast = false;
  for (const [z, base, height, colour, k] of [[-1500, 40, 150, 0x4a3560, 1], [-1050, 10, 120, 0x35294e, 2], [-640, -10, 70, 0x2a2440, 3]] as const) {
    f.glow = 0.75;
    let last: V3 = [-1700, base, z];
    for (let x = -1600; x <= 1700; x += 85) {
      const y = base + height * (0.45 + 0.55 * Math.sin(x * 0.0031 * k + k * 2) * Math.cos(x * 0.0017 + k));
      const next: V3 = [x, y + f.rnd() * 22, z + f.rnd() * 60];
      f.quad([last[0], -60, z + 100], [next[0], -60, z + 100], next, last, colour, [x, 0, z - 1000]);
      last = next;
    }
  }
  f.glow = 0;
}

function field(f: Facets, p: Palette, x0: number, x1: number, z0: number, z1: number, step: number, paint: (x: number, z: number) => number[]): void {
  const y = (x: number, z: number): number => (z < -260 ? (-260 - z) * 0.05 : 0);
  const at = (i: number, j: number): V3 => {
    const x = x0 + i * step + ((i * 13 + j * 29) % 11) - 5;
    const z = z0 + j * step + ((i * 17 + j * 7) % 9) - 4;
    return [x, y(x, z), z];
  };
  f.cast = false;
  for (let j = 0; z0 + j * step < z1; j += 1) {
    for (let i = 0; x0 + i * step < x1; i += 1) {
      const a = at(i, j);
      f.quad(a, at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), paint(a[0], a[2]), [a[0], -9e3, a[2]]);
    }
  }
  f.cast = true;
}

function titleSet(f: Facets, p: Palette): void {
  const road = (x: number, z: number): number => Math.abs(x - 118 - Math.sin(z * 0.008) * 40 + (z + 20) * -0.32);
  field(f, p, -900, 1000, -640, 420, 26, (x, z) => (road(x, z) < 30 ? p.path : (Math.sin(x * 0.013) + Math.cos(z * 0.017) > 0.7 ? p.patch : p.ground)));
  hills(f);
  const put = (kind: string, x: number, z: number, yaw: number, scale: number, v: number): void => {
    const art = propArt(kind, 'farm');
    if (art) f.at(x, z < -260 ? (-260 - z) * 0.05 : 0, z, yaw, scale, () => art(f, v, p));
  };
  put('barn', 128, -110, 0.22, 1.12, 0.5);
  put('silo', 268, -128, 0, 1.25, 0.2);
  put('silo', 318, -190, 0, 1.1, 0.8);
  put('windmill', -190, -210, 0.2, 1.25, 0.3);
  put('coop', 330, -30, -0.35, 1, 0.5);
  put('tractor', 236, 30, 2.6, 1, 0.2);
  put('haystack', -6, -78, 0, 0.9, 0.4);
  put('hay', -34, -40, 0.4, 1, 0.2);
  put('hay', -66, -62, 0.4, 1, 0.3);
  put('scarecrow', -236, 26, 0.1, 1.05, 0.55);
  put('well', -24, 8, 0, 1, 0.5);
  for (let i = 0; i < 26; i += 1) {
    const x = -760 + i * 62 + f.rnd() * 30;
    put('tree', x, -330 - f.rnd() * 210, 0, 1.1 + f.rnd() * 0.7, f.rnd());
  }
  for (const [x, z] of [[-330, -90], [-420, -20], [440, -120], [500, -20], [-120, -250]]) put('tree', x, z, 0, 1.3, f.rnd());
  // Fence line walks the eye in from the left.
  const wood = [0x7d6249, 0x715740, 0x8a6d50];
  for (let i = 0; i < 11; i += 1) {
    const [x, z] = [-430 + i * 38, 118 - i * 9.5];
    if (i === 6) continue;
    f.box(x, 0, z, 6, 30, 6, wood, 0.8);
    if (i !== 5 && i < 10) for (const y of [12, 22]) f.bar([x, y, z], [x + 38, y + (i % 3) - 1, z - 9.5], 3.5, wood);
  }
  f.cast = false;
  f.sway = 1;
  for (let row = 0; row < 8; row += 1) {
    for (let i = 0; i < 58; i += 1) {
      const x = -470 + i * 7.4 + f.rnd() * 3;
      const z = 82 - row * 17 - i * 1.8;
      f.blade(x, z, 24 + f.rnd() * 10, 8, (f.rnd() - 0.5) * 8, 2, [0xc79a4b, 0xb98c42, 0xd6ab5a, 0xa87d3b]);
    }
  }
  for (let i = 0; i < 420; i += 1) {
    const x = -420 + f.rnd() * 900;
    const z = -40 + f.rnd() * 330;
    if (road(x, z) > 34) f.blade(x, z, 7 + f.rnd() * 8, 4, (f.rnd() - 0.5) * 7, 1, p.tuft);
  }
  f.sway = 0;
  f.cast = true;
}

function lobbySet(f: Facets, p: Palette): void {
  field(f, p, -640, 640, -560, 300, 22, (x, z) => (Math.hypot(x, z * 1.3 + 26) < 150 ? p.path : Math.sin(x * 0.02) * Math.cos(z * 0.023) > 0.35 ? p.patch : p.ground));
  for (let i = 0; i < 40; i += 1) {
    const a = Math.PI + (i / 39) * Math.PI;
    const r = 235 + f.rnd() * 90;
    f.at(Math.cos(a) * r * 1.25, -8, Math.sin(a) * r * 0.9, i, 1.2 + f.rnd() * 1.1, () => f.blob(0, 6, 0, 26, 30 + f.rnd() * 44, 24, p.cliff, 0.2));
  }
  for (let i = 0; i < 16; i += 1) {
    const a = f.rnd() * Math.PI * 2;
    const r = 60 + f.rnd() * 26;
    f.blob(Math.cos(a) * r, 0, -26 + Math.sin(a) * r * 0.8, 6 + f.rnd() * 7, 5 + f.rnd() * 6, 7, p.rock, 0.2);
  }
  for (const [x, z, k, v] of [[-210, -120, 1, 0.2], [215, -95, 1, 0.7], [-265, 10, 1, 0.5], [262, 30, 1, 0.4]]) f.at(x, 0, z, 0, k, () => propArt('crystal', 'crater')?.(f, v, p));
  f.at(-165, 0, -190, 0.4, 1, () => propArt('wreck-tractor', 'crater')?.(f, 0.2, p));
}

/** Set dressing behind the title and lobby. Built on first use, freed when a run starts. */
export class Vista {
  readonly group = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(34, 16 / 9, 10, 4200);
  readonly palettes: Record<MenuScene, Palette> = { title: TITLE, lobby: LOBBY };
  private readonly sets = {} as Record<MenuScene, THREE.Group>;
  private readonly shadow = createShadowMaterial();
  private readonly skyMaterial = new THREE.ShaderMaterial({
    name: 'sky', depthWrite: false, depthTest: false,
    vertexShader: 'attribute vec4 aColor; varying vec3 vC; void main() { vC = aColor.rgb; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }'
  });
  private readonly frame: RenderFrame;
  private time = 0;

  constructor(private readonly ground: THREE.Material) {
    this.frame = { localId: 0, guestIds: [], crew: [], snapshot: fakeSnapshot() };
  }

  /** Builds both sets in short steps, so the loading bar keeps moving. */
  *build(): Generator<void, void> {
    for (const [scene, seed, draw] of [['title', 21, titleSet], ['lobby', 34, lobbySet]] as const) {
      const p = this.palettes[scene];
      const f = new Facets(seed);
      draw(f, p);
      yield;
      const set = new THREE.Group();
      const mesh = new THREE.Mesh(f.bake(p, false), this.ground);
      set.add(mesh);
      yield;
      const cast = f.bakeShadow();
      if (cast) {
        const s = new THREE.Mesh(cast, this.shadow);
        s.renderOrder = 1;
        set.add(s);
      }
      yield;
      if (scene === 'title') {
        const above = new Facets(5);
        sky(above);
        const dome = new THREE.Mesh(above.bake(p, true), this.skyMaterial);
        dome.renderOrder = -10;
        dome.frustumCulled = false;
        set.add(dome);
      }
      this.sets[scene] = set;
      this.group.add(set);
      yield;
    }
  }

  /** Positions camera and actors, and paints the moving parts. Returns the frame for Creatures. */
  draw(b: Brush, scene: MenuScene, dt: number, aspect: number, picked: ReadonlySet<ClassId>): RenderFrame {
    this.time += dt;
    const t = this.time;
    this.sets.title.visible = scene === 'title';
    this.sets.lobby.visible = scene === 'lobby';
    const cam = this.camera;
    cam.aspect = aspect;
    // Narrow windows back off instead of cropping the barn or the outer heroes.
    const back = Math.max(1, 1.6 / aspect);
    if (scene === 'title') {
      if (aspect < 1) {
        // Upright, the menu is under the heroes instead of beside them: centre them, come closer, and look lower.
        cam.position.set(66 + Math.sin(t * 0.07) * 20, 50 + Math.sin(t * 0.11) * 5, 450 / aspect);
        cam.lookAt(82 + Math.sin(t * 0.07) * 6, -14, -100);
      } else {
        cam.position.set(-8 + Math.sin(t * 0.07) * 26, 50 + Math.sin(t * 0.11) * 5, 388 * back);
        cam.lookAt(26 + Math.sin(t * 0.07) * 9, 78, -100);
      }
      shared.uFall.value.set(520, 1500);
      shared.uFocus.value.set(20, 0, 40);
    } else {
      cam.position.set(Math.sin(t * 0.1) * 22, 104, 292 * back);
      cam.lookAt(0, 32, -14);
      shared.uFall.value.set(210, 500);
      shared.uFocus.value.set(0, 0, 0);
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    shared.uRight.value.set(e[0], e[1], e[2]);
    shared.uUp.value.set(e[4], e[5], e[6]);
    if (scene === 'title') this.title(b, t);
    else this.lobby(b, t, picked);
    return this.frame;
  }

  private title(b: Brush, t: number): void {
    const [ix, , iz] = IMPACT;
    for (let i = 0; i < 9; i += 1) {
      const a = i * 0.7 - 2.8;
      const h = 210 - Math.abs(i - 4) * 34;
      b.shapes.gem.add(ix + Math.sin(a) * 90, h * 0.5, iz + (i % 3) * 24, i, h * 0.34, h, h * 0.34, METEOR_TINTS[i % 5], 0.95, 1, Math.sin(a) * -0.42);
    }
    // Tapering shafts, widest where they leave the ground.
    for (let i = 0; i < 5; i += 1) {
      const wide = 210 - i * 38 + Math.sin(t * 0.9 + i) * 9;
      b.shapes.streak.add(ix, -20, iz, 0, 1500 + i * 60, wide, wide, i === 4 ? [1, 1, 1] : ICE, 1, 0.085 + i * 0.02, -Math.PI / 2, 0.35 + i * 0.12, 0.95);
    }
    for (let i = trickle(b, 26); i > 0; i -= 1) {
      b.particles.emit(Mote.spark, ix + rand(-190, 190), rand(20, 120), iz + 60, rand(-8, 8), rand(30, 90), 0, METEOR_TINTS[i % 5], rand(2.5, 6), rand(3, 6), 0, 0.25);
    }
    for (let i = trickle(b, 9); i > 0; i -= 1) {
      b.particles.emit(Mote.spark, rand(-330, 330), rand(8, 70), rand(-90, 230), rand(-9, 9), rand(-2, 9), rand(-5, 5), WARM, rand(0.9, 1.7), rand(3, 6), 0, 0.25);
    }
    b.shapes.sails.add(-190 + 17, 135, -210 + 20, 0.2, 1.3, 1.3, 1.3, [1, 1, 1], 0, 1, t * 0.45, 0, 0, 1);
    b.lights.add(112, -20, 150, [1.3, 0.8, 0.4], 1.1);
    b.lights.add(200, -190, 420, ICE, 0.8);
    const spots = [[18, 100], [58, 124], [100, 104], [142, 122]];
    this.cast(t, (p, i) => {
      [p.x, p.y] = spots[i];
      // Three-quarter to the camera; now and then one of them checks on the light behind the barn.
      const uneasy = Math.max(0, Math.sin(t * 0.37 + i * 1.9) - 0.72) / 0.28;
      p.aim = STANCES[i] + Math.sin(t * 0.5 + i * 2.3) * 0.07 + smooth(uneasy) * GLANCE[i];
      b.lights.add(p.x, p.y, 54, CLASS_RGB[CLASS_IDS[i]], 0.8);
    });
  }

  private lobby(b: Brush, t: number, picked: ReadonlySet<ClassId>): void {
    drawShard(b, 0, -40, 1, false, 1.25);
    b.decals.round(Shape.dial, 0, -40, SHARD_RADIUS, ICE, 0.4, 0, 5);
    for (let i = 0; i < 3; i += 1) b.shapes.streak.add(0, 60, -40, 0, 420, 70 - i * 22, 70 - i * 22, ICE, 1, 0.1 + i * 0.03, -Math.PI / 2, 0.3 + i * 0.2, 0.95);
    for (let i = trickle(b, 14); i > 0; i -= 1) {
      b.particles.emit(Mote.spark, rand(-60, 60), rand(4, 50), rand(-80, 0), rand(-5, 5), rand(18, 44), rand(-5, 5), METEOR_TINTS[Math.floor(rand(0, 5))], rand(1.4, 2.6), rand(2, 4), 0, 0.3);
    }
    const spots = [[-112, 32], [-41, 68], [41, 68], [112, 32]];
    this.cast(t, (p, i) => {
      const id = CLASS_IDS[i];
      [p.x, p.y] = spots[i];
      p.aim = Math.PI / 2 - (p.x / 112) * -0.35;
      const chosen = picked.has(id);
      b.lights.add(p.x, p.y, chosen ? 92 : 62, CLASS_RGB[id], chosen ? 1.5 : 0.5);
      if (chosen) b.decals.round(Shape.dial, p.x, p.y, 34, CLASS_RGB[id], 0.95, 1, 4);
    });
  }

  private cast(t: number, place: (p: PlayerSnap, index: number) => void): void {
    const { players } = this.frame.snapshot;
    for (let i = 0; i < players.length; i += 1) {
      place(players[i], i);
      players[i].actionT = t;
    }
  }

  /** Ids 1..4 stand for the four classes in the fake frame. */
  classOf = (id: number): ClassId => CLASS_IDS[(id - 1) % 4];

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.shadow.dispose();
    this.skyMaterial.dispose();
  }
}

function fakeSnapshot(): Snapshot {
  const players = CLASS_IDS.map((_, i): PlayerSnap => ({
    id: i + 1, x: 0, y: 0, vx: 0, vy: 0, aim: Math.PI / 2, status: 'alive', action: 'none', actionT: 0, hp: 1, maxHp: 1,
    shield: 0, level: 1, xp: 0, xpNext: 1, secondaryCd: 0, secondaryCdMax: 1, dashCharges: 1, dashMax: 1, dashCd: 0,
    ult: 0, revive: 0, bleedout: 0, invulnerable: false, ack: 0, moveSpeed: 0
  }));
  return {
    tick: 0, paused: false, stage: { index: 0, phase: 'intro', timer: 0, threat: 0, shards: [], rift: null, bossId: 0 },
    players, enemies: [], projectiles: [], zones: [], orbitals: [], pickups: [], events: []
  };
}
