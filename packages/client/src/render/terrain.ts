import type * as THREE from 'three';

import { PROP_SIZE, TILE_SIZE, Tile, blocksWalk, type BiomeId, type LevelData } from '@starbuds/shared';

import { Facets, type Paint, type V3 } from './facets';
import { PALETTES, rgb, type Palette } from './palette';
import { LEAN, farTree, filler, propArt } from './props';

type LevelProp = LevelData['props'][number];

/** Tiles of scenery beyond the map edge; the camera can see about ten. */
const APRON = 14;
const CHUNK = 18;
const CELL = TILE_SIZE / 2;

/** A soft pool of light that belongs to the scenery. */
export interface FixedLight {
  x: number;
  z: number;
  r: number;
  color: readonly [number, number, number];
  pulse: number;
}

export interface WorldMeshes {
  ground: THREE.BufferGeometry[];
  shadows: THREE.BufferGeometry[];
  lights: FixedLight[];
  windmills: Array<{ x: number; z: number; phase: number }>;
  /** Where the meteor struck, in the crater only. */
  impact: { x: number; z: number } | null;
}

export function hash(x: number, y: number, k = 0): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 2246822519);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smooth(x: number, y: number, k: number): number {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - x0, y - y0];
  const [su, sv] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const a = hash(x0, y0, k) * (1 - su) + hash(x0 + 1, y0, k) * su;
  const b = hash(x0, y0 + 1, k) * (1 - su) + hash(x0 + 1, y0 + 1, k) * su;
  return a * (1 - sv) + b * sv;
}

class Ground {
  readonly w: number;
  readonly h: number;
  /** Steps from the nearest walkable tile, over the map plus its apron. */
  readonly depth: Uint8Array;
  /** Wall tiles that already carry a prop. */
  readonly covered: Uint8Array;

  constructor(readonly level: LevelData) {
    this.w = level.width + APRON * 2;
    this.h = level.height + APRON * 2;
    this.depth = new Uint8Array(this.w * this.h).fill(255);
    this.covered = new Uint8Array(level.width * level.height);
    let edge: number[] = [];
    for (let y = 0; y < level.height; y += 1) {
      for (let x = 0; x < level.width; x += 1) {
        const t = level.tiles[y * level.width + x];
        if (t === Tile.wall || t === Tile.void) continue;
        const i = (y + APRON) * this.w + x + APRON;
        this.depth[i] = 0;
        edge.push(i);
      }
    }
    for (let d = 1; edge.length > 0; d += 1) {
      const next: number[] = [];
      for (const i of edge) {
        const x = i % this.w;
        const near = [x > 0 ? i - 1 : -1, x < this.w - 1 ? i + 1 : -1, i - this.w, i + this.w];
        for (const j of near) {
          if (j < 0 || j >= this.depth.length || this.depth[j] !== 255) continue;
          this.depth[j] = d;
          next.push(j);
        }
      }
      edge = next;
    }
    for (const p of level.props) {
      const size = PROP_SIZE[p.kind];
      if (!size) continue;
      const x0 = Math.round(p.x / TILE_SIZE - size.w / 2);
      const y0 = Math.round(p.y / TILE_SIZE - size.h / 2);
      for (let y = y0; y < y0 + size.h; y += 1) this.covered.fill(1, y * level.width + x0, y * level.width + x0 + size.w);
    }
  }

  tile(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= this.level.width || ty >= this.level.height) return Tile.void;
    return this.level.tiles[ty * this.level.width + tx];
  }

  deep(tx: number, ty: number): number {
    const x = tx + APRON;
    const y = ty + APRON;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 20;
    return this.depth[y * this.w + x];
  }

  isCovered(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.level.width && ty < this.level.height && this.covered[ty * this.level.width + tx] === 1;
  }

  /** Corner of the half-tile lattice. Flat wherever anything can stand. */
  vertex(cx: number, cy: number): V3 {
    let deepest = 99;
    let wet = 0;
    let dry = 0;
    let pullX = 0;
    let pullY = 0;
    for (const [ox, oy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const [tx, ty] = [(cx + ox) >> 1, (cy + oy) >> 1];
      const t = this.tile(tx, ty);
      deepest = Math.min(deepest, this.isCovered(tx, ty) ? 0 : this.deep(tx, ty));
      if (t === Tile.water) {
        wet += 1;
        pullX += ox + 0.5;
        pullY += oy + 0.5;
      } else dry += 1;
    }
    const shift = wet > 0 && dry > 0 ? 3 : 5;
    // Cut the corners off the shoreline so ponds are not made of squares.
    const cut = wet === 1 || wet === 3 ? 7 : 0;
    const side = wet === 1 ? 1 : -1;
    const x = cx * CELL + (hash(cx, cy, 1) - 0.5) * 2 * shift + Math.sign(pullX) * cut * side;
    const z = cy * CELL + (hash(cx, cy, 2) - 0.5) * 2 * shift + Math.sign(pullY) * cut * side;
    let y = wet > 0 && dry === 0 ? -7 : wet > 0 ? -2 : 0;
    if (deepest > 0) {
      const crater = this.level.biome === 'crater';
      const rise = crater ? 17 : 5;
      y = Math.min(deepest, crater ? 9 : 12) * rise * (0.6 + 0.8 * smooth(cx * 0.21, cy * 0.21, 3));
    }
    return [x, y, z];
  }

  /** Within a stride of a pool. */
  nearWater(x: number, z: number): boolean {
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      if (this.tile(Math.floor((x + Math.cos(a) * 11) / TILE_SIZE), Math.floor((z + Math.sin(a) * 11) / TILE_SIZE)) === Tile.water) return true;
    }
    return false;
  }
}

function groundPaint(g: Ground, x: number, z: number, p: Palette): Paint {
  const at = g.tile(Math.floor(x / TILE_SIZE), Math.floor(z / TILE_SIZE));
  if (at === Tile.water) return p.water;
  if (at === Tile.void || (at === Tile.wall && !g.isCovered(Math.floor(x / TILE_SIZE), Math.floor(z / TILE_SIZE)))) return p.cliff;
  // Wander the lookup a little so paths have broken edges instead of tile steps.
  const wx = x + (smooth(x * 0.05, z * 0.05, 5) - 0.5) * 26;
  const wz = z + (smooth(x * 0.05, z * 0.05, 6) - 0.5) * 26;
  const t = g.tile(Math.floor(wx / TILE_SIZE), Math.floor(wz / TILE_SIZE));
  if (g.level.biome === 'crater') return g.nearWater(x, z) ? p.shore : strata(g, x, z, p, t);
  if (t === Tile.path) return p.path;
  if (t === Tile.tall) return p.tall;
  return smooth(x * 0.011, z * 0.011, 7) > 0.6 ? p.patch : p.ground;
}

/** The blast left rings: scorched bands that pull the eye to the middle of the map from anywhere. */
function strata(g: Ground, x: number, z: number, p: Palette, tile: number): Paint {
  const { bossArena } = g.level;
  const a = Math.atan2(z - bossArena.y, x - bossArena.x);
  const r = Math.hypot(x - bossArena.x, z - bossArena.y) + (smooth(Math.cos(a) * 5 + 9, Math.sin(a) * 5 + 9, 21) - 0.5) * 70;
  if (r < 74) return SCORCH;
  const band = (r / 118) % 1;
  if (r > 330 && tile === Tile.path) return p.path;
  if (r > 330 && tile === Tile.tall) return p.tall;
  if (r < 330) return band < 0.42 ? p.tall : p.path;
  return band < 0.3 ? p.patch : p.ground;
}
const SCORCH = [0x26202c, 0x2b2430, 0x231d29];

function drawGround(f: Facets, g: Ground, p: Palette, tx: number, ty: number): void {
  const outer = tx < 0 || ty < 0 || tx >= g.level.width || ty >= g.level.height;
  const step = outer ? 2 : 1;
  const wet = g.tile(tx, ty) === Tile.water;
  f.cast = false;
  f.vary = wet ? 0.5 : 0.42;
  f.shimmer = wet ? 1 : 0;
  f.glow = wet ? (g.level.biome === 'crater' ? 0.5 : 0.25) : 0;
  for (let cy = ty * 2; cy < ty * 2 + 2; cy += step) {
    for (let cx = tx * 2; cx < tx * 2 + 2; cx += step) {
      const a = g.vertex(cx, cy);
      const b = g.vertex(cx + step, cy);
      const c = g.vertex(cx + step, cy + step);
      const d = g.vertex(cx, cy + step);
      const tri = (u: V3, v: V3, w: V3): void => {
        const paint = groundPaint(g, (u[0] + v[0] + w[0]) / 3, (u[2] + v[2] + w[2]) / 3, p);
        // Neighbouring facets agree on a shade; a field of confetti would fight the characters for attention.
        const list = paint as readonly number[];
        const shade = wet ? paint : list[Math.floor(smooth(u[0] * 0.02, u[2] * 0.02, 17) * list.length * 0.999)];
        f.tri(u, v, w, shade, [u[0], -1e5, u[2]]);
      };
      if (hash(cx, cy, 4) < 0.5) {
        tri(a, b, c);
        tri(a, c, d);
      } else {
        tri(b, c, d);
        tri(b, d, a);
      }
    }
  }
  f.cast = true;
  f.vary = 1;
  f.shimmer = 0;
  f.glow = 0;
}

/** Posts at each fence tile, rails towards fenced neighbours. Stone walls in the orchard wood. */
function drawFence(f: Facets, g: Ground, p: Palette, tx: number, ty: number): void {
  const x = (tx + 0.5) * TILE_SIZE;
  const z = (ty + 0.5) * TILE_SIZE;
  const r = hash(tx, ty, 8);
  const joins = [[1, 0], [0, 1]].filter(([ox, oy]) => g.tile(tx + ox, ty + oy) === Tile.fence);
  if (g.level.biome === 'wood') {
    f.box(x, 0, z, 29, 12 + r * 6, 25, p.rock, 0.86);
    f.box(x + (r - 0.5) * 8, 12 + r * 5, z, 17, 5, 17, p.rock, 0.8);
    for (const [ox, oy] of joins) f.box(x + ox * 16, 0, z + oy * 16, 16 + oy * 6, 11 + r * 4, 16 + ox * 6, p.rock, 0.9);
    if (r > 0.6) f.blob(x - 6, 14, z + 5, 9, 4, 7, p.leaf2, 0.2);
    return;
  }
  const wood = [0x7d6249, 0x715740, 0x8a6d50];
  f.box(x, 0, z, 5.5, 18 + r * 3, 5.5, wood, 0.85);
  for (const [ox, oy] of joins) {
    const sag = (r - 0.5) * 3;
    for (const y of [7, 14]) f.bar([x, y, z], [x + ox * 32, y + sag, z + oy * 32], 3.4, wood);
  }
  // A lone post still needs to look like it blocks the way.
  const single = joins.length === 0 && g.tile(tx - 1, ty) !== Tile.fence && g.tile(tx, ty - 1) !== Tile.fence;
  if (single) for (const y of [7, 14]) f.bar([x - 15, y + 1, z], [x + 15, y - 1, z], 3.4, wood);
}

function drawTall(f: Facets, g: Ground, p: Palette, tx: number, ty: number, density: number): void {
  const x0 = tx * TILE_SIZE;
  const z0 = ty * TILE_SIZE;
  f.cast = false;
  f.sway = 1;
  const { biome } = g.level;
  if (biome === 'farm') {
    // Two ruler-straight rows per tile, so a field reads as planted.
    const n = density > 0.7 ? 5 : 3;
    for (const row of [8, 24]) {
      for (let i = 0; i < n; i += 1) {
        const x = x0 + ((i + 0.5) / n) * 32 + (f.rnd() - 0.5) * 4;
        const h = f.range(19, 27);
        const lean = (f.rnd() - 0.5) * 6;
        const ripe = smooth(tx * 0.35, ty * 0.35, 12) > 0.42;
        const paint = ripe ? [0xc79a4b, 0xb98c42, 0xd6ab5a, 0xa87d3b] : [0x7d8a45, 0x8a9449, 0x6f7d40];
        f.blade(x, z0 + row, h, 7, lean, 2, paint);
        f.blade(x + 3, z0 + row + 2, h * 0.7, 6, lean + 6, 3, paint);
      }
    }
  } else {
    const n = Math.round((biome === 'wood' ? 6 : 3) * density);
    for (let i = 0; i < n; i += 1) {
      f.blade(x0 + f.rnd() * 32, z0 + f.rnd() * 32, f.range(9, 18), 5, biome === 'wood' ? 6 : (f.rnd() - 0.5) * 8, -2, p.tuft);
    }
  }
  f.sway = 0;
  f.cast = true;
}

/** Walk-through detail the level data does not need to carry. */
/** Halfway from the ground towards a colour of its own: enough to notice on a walk, never in a fight. */
function sink(paint: number, p: Palette, k: number): number {
  const [a, b] = [rgb(p.ground[0]), rgb(paint)];
  const at = (i: number): number => Math.round((a[i] + (b[i] - a[i]) * k) * 255);
  return (at(0) << 16) | (at(1) << 8) | at(2);
}

/**
 * Ground cover comes in drifts with bare field between them, and stays close to the ground's own colour. Anything
 * small, bright and evenly scattered would read as loot.
 */
function drawDressing(f: Facets, g: Ground, p: Palette, tx: number, ty: number, tile: number, density: number): void {
  const r = hash(tx, ty, 9);
  const x = (tx + hash(tx, ty, 10)) * TILE_SIZE;
  const z = (ty + hash(tx, ty, 11)) * TILE_SIZE;
  const { biome } = g.level;
  f.cast = false;
  if (tile === Tile.ground) {
    const lush = smooth(tx * 0.19, ty * 0.19, 30);
    if (r < (lush - 0.42) * 1.3 * density) {
      f.sway = 0.8;
      const tuft = p.tuft.map((c) => sink(c, p, 0.62));
      for (let i = 0; i < 4; i += 1) f.blade(x + (i - 1.5) * 3.4, z + (i % 2) * 3, 6 + ((i * 5) % 7), 3.6, (i - 1.5) * 2.4, 1, tuft);
      f.sway = 0;
    }
    const bloom = smooth(tx * 0.23, ty * 0.23, 31);
    if (bloom > 0.7 && hash(tx, ty, 32) < 0.42) flowers(f, p, biome, x, z, smooth(tx * 0.09, ty * 0.09, 33));
  }
  const stony = smooth(tx * 0.21, ty * 0.21, 34);
  if (stony > 0.74 && hash(tx, ty, 35) < 0.2) {
    const grey = sink(p.rock[2], p, 0.6);
    for (let i = 0; i < 3; i += 1) f.blob(x + (i - 1) * 8, 0.6, z + (i % 2) * 7, 3.4 + i, 2, 3.8, grey, 0.2);
  }
  if (biome === 'crater' && tile !== Tile.path && r > 0.985) f.box(x, 0, z, 10, 4, 5, [0x6a4638, 0x5f5f68], 0.7);
  f.cast = true;
}

/** One kind of flower per drift. */
function flowers(f: Facets, p: Palette, biome: BiomeId, x: number, z: number, kind: number): void {
  if (biome === 'farm') {
    const petal = sink(kind < 0.4 ? 0x9a5f45 : kind < 0.62 ? 0xa89a72 : 0x716a8a, p, 0.62);
    for (let i = 0; i < 3; i += 1) f.blob(x + (i - 1) * 7, 3.5, z + ((i * 5) % 3) * 4, 1.7, 1.1, 1.7, petal, 0);
  } else if (biome === 'wood') {
    f.lathe(x, z, 5, [[0, 1.5], [3.5, 1.3]], sink(0xa89878, p, 0.6), 0, false);
    f.lathe(x, z, 5, [[3.5, 3.8], [6, 0]], sink(0x86503f, p, 0.7), 0.05);
  } else {
    f.crystal(x, -1, z, 2.6, 8, 3, 1, p.cliff, 4);
  }
}

function drawWallTile(f: Facets, g: Ground, p: Palette, tx: number, ty: number): void {
  const deep = g.deep(tx, ty);
  const r = hash(tx, ty, 13);
  const { biome } = g.level;
  const x = (tx + 0.5 + (hash(tx, ty, 14) - 0.5) * 0.3) * TILE_SIZE;
  const z = (ty + 0.5 + (hash(tx, ty, 15) - 0.5) * 0.3) * TILE_SIZE;
  const y = deep > 1 ? g.vertex(tx * 2 + 1, ty * 2 + 1)[1] : 0;
  if (deep <= 1) f.at(x, 0, z, r * 6, 1, () => filler(f, r, p, biome, false));
  else if (deep <= 3 && biome !== 'crater') {
    if (r < 0.62) f.at(x, y, z, 0, 1, () => filler(f, r / 0.62, p, biome, true));
  } else if (deep <= 3) f.at(x, y - 6, z, r * 6, 1, () => filler(f, r, p, biome, true));
  else if (r < (biome === 'crater' ? 0.12 : 0.34)) {
    f.cast = false;
    f.at(x, y, z, 0, 1 + r, () => farTree(f, r * 2.9, p, biome));
    f.cast = true;
  }
}

/** Reeds and stones where water meets land. */
function drawShore(f: Facets, g: Ground, p: Palette, tx: number, ty: number): void {
  if (g.level.biome === 'crater') return;
  const r = hash(tx, ty, 16);
  const land = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ox, oy]) => g.tile(tx + ox, ty + oy) !== Tile.water);
  if (land.length === 0) {
    if (r < 0.16 && g.level.biome === 'farm') f.lathe((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 6, [[-4, 7], [-3.4, 6]], [0x5f7a45, 0x6d8a4c], 0.1);
    return;
  }
  const [ox, oy] = land[Math.floor(r * land.length)];
  const x = (tx + 0.5 + ox * 0.4) * TILE_SIZE;
  const z = (ty + 0.5 + oy * 0.4) * TILE_SIZE;
  if (r < 0.5) f.blob(x, 0, z, 7 + r * 8, 5, 7, p.rock, 0.2);
  f.sway = 0.7;
  f.cast = false;
  for (let i = 0; i < 4; i += 1) f.blade(x + (i - 1.5) * 5, z + (i % 2) * 5, 14 + i * 3, 3.5, 2, 1, p.tuft);
  f.sway = 0;
  f.cast = true;
}

/** Planks wherever land interrupts the creek: the ford has to be findable at a glance mid-fight. */
function drawCrossing(f: Facets, g: Ground, tx: number, ty: number): void {
  if (g.level.biome !== 'wood' || blocksWalk(g.tile(tx, ty))) return;
  const wet = (ox: number, oy: number): boolean => {
    for (let i = 1; i <= 5; i += 1) if (g.tile(tx + ox * i, ty + oy * i) === Tile.water) return true;
    return false;
  };
  const ns = wet(0, -1) && wet(0, 1);
  const ew = !ns && wet(-1, 0) && wet(1, 0);
  if (!ns && !ew) return;
  f.cast = false;
  for (let i = 0; i < 4; i += 1) {
    const o = (i + 0.5) * 8;
    const paint = [0x7a5f49, 0x6c5341, 0x866a50];
    if (ns) f.box(tx * 32 + o, 0, (ty + 0.5) * 32, 7, 1.6, 33, paint);
    else f.box((tx + 0.5) * 32, 0, ty * 32 + o, 33, 1.6, 7, paint);
  }
  f.cast = true;
}

/**
 * Builds the level a chunk at a time, nearest to `near` first, pushing finished meshes into `out`. Each step is a few
 * milliseconds, so the caller decides how much of a frame to spend.
 */
export function* buildWorld(level: LevelData, density: number, near: { x: number; y: number }, out: WorldMeshes): Generator<void, void> {
  const p = PALETTES[level.biome];
  const g = new Ground(level);
  const chunksX = Math.ceil((level.width + APRON * 2) / CHUNK);
  const chunksY = Math.ceil((level.height + APRON * 2) / CHUNK);
  const chunkOf = (tx: number, ty: number): number => Math.floor((ty + APRON) / CHUNK) * chunksX + Math.floor((tx + APRON) / CHUNK);
  const props = Array.from({ length: chunksX * chunksY }, (): LevelProp[] => []);
  for (const prop of level.props) props[chunkOf(Math.floor(prop.x / TILE_SIZE), Math.floor(prop.y / TILE_SIZE))].push(prop);
  const distance = (i: number): number => {
    const cx = (((i % chunksX) + 0.5) * CHUNK - APRON) * TILE_SIZE;
    const cy = ((Math.floor(i / chunksX) + 0.5) * CHUNK - APRON) * TILE_SIZE;
    return Math.hypot(cx - near.x, cy - near.y);
  };
  const order = props.map((_, i) => i).sort((a, b) => distance(a) - distance(b));
  yield;
  for (const i of order) {
    const f = new Facets(level.seed + i * 977 + 13);
    const tx0 = (i % chunksX) * CHUNK - APRON;
    const ty0 = Math.floor(i / chunksX) * CHUNK - APRON;
    const tx1 = Math.min(tx0 + CHUNK, level.width + APRON);
    const ty1 = Math.min(ty0 + CHUNK, level.height + APRON);
    for (let ty = ty0; ty < ty1; ty += 1) for (let tx = tx0; tx < tx1; tx += 1) drawTile(f, g, p, tx, ty, density);
    for (const prop of props[i]) {
      const art = propArt(prop.kind, level.biome);
      if (art) f.at(prop.x, 0, prop.y, 0, 1, () => art(f, prop.variant, p));
      light(out, prop.kind, prop.x, prop.y, prop.variant);
    }
    if (f.count === 0) continue;
    out.ground.push(f.bake(p));
    const shadow = f.bakeShadow();
    if (shadow) out.shadows.push(shadow);
    yield;
  }
}

export function emptyWorld(level: LevelData): WorldMeshes {
  const impact = level.biome === 'crater' ? { x: level.bossArena.x, z: level.bossArena.y } : null;
  return { ground: [], shadows: [], lights: [], windmills: [], impact };
}

function drawTile(f: Facets, g: Ground, p: Palette, tx: number, ty: number, density: number): void {
  const tile = g.tile(tx, ty);
  drawGround(f, g, p, tx, ty);
  if (tile === Tile.fence) drawFence(f, g, p, tx, ty);
  else if (tile === Tile.tall) drawTall(f, g, p, tx, ty, density);
  else if (tile === Tile.water) drawShore(f, g, p, tx, ty);
  else if (!blocksWalk(tile)) drawDressing(f, g, p, tx, ty, tile, density);
  else if (!g.isCovered(tx, ty)) drawWallTile(f, g, p, tx, ty);
  drawCrossing(f, g, tx, ty);
}

function light(out: WorldMeshes, kind: string, x: number, y: number, v: number): void {
  const psi = [0.55, 0.6, 1.1] as const;
  if (kind === 'barn') {
    out.lights.push({ x, z: y + 92, r: 130, color: [1.3, 0.8, 0.35], pulse: 0.08 });
  } else if (kind === 'coop') out.lights.push({ x: x + 18, z: y + 44, r: 60, color: [1, 0.62, 0.28], pulse: 0.08 });
  else if (kind === 'tractor') out.lights.push({ x: x + 62, z: y, r: 62, color: [1, 0.72, 0.36], pulse: 0 });
  else if (kind === 'mill') out.lights.push({ x, z: y + 10, r: 110, color: [0.9, 0.6, 0.3], pulse: 0.15 });
  else if (kind === 'mushroom') out.lights.push({ x, z: y + 6, r: 52, color: [0.3, 0.85, 0.75], pulse: 0.25 });
  else if (kind === 'crystal') out.lights.push({ x, z: y + 4, r: 66, color: psi, pulse: 0.2 + v * 0.1 });
  else if (kind === 'bigcrystal') out.lights.push({ x, z: y + 8, r: 125, color: psi, pulse: 0.2 + v * 0.1 });
  else if (kind.startsWith('wreck')) out.lights.push({ x: x - 30, z: y + 18, r: 80, color: psi, pulse: 0.2 });
  if (kind === 'windmill') out.windmills.push({ x, z: y, phase: v * 6 });
}

export { LEAN };
