import { TILE_SIZE } from './constants';
import { STAGES } from './content/stages';
import { Tile, blocksWalk, type LevelData, type Prop } from './level';
import { Rng } from './math';

/**
 * Solid props and the tiles they cover. The renderer uses the same table to know which wall tiles already have
 * something standing on them. Anything missing from it is walk-through dressing.
 */
export const PROP_SIZE: Record<string, { w: number; h: number }> = {
  // farm
  barn: { w: 7, h: 5 }, silo: { w: 2, h: 2 }, coop: { w: 3, h: 2 }, windmill: { w: 2, h: 2 }, tractor: { w: 2, h: 2 },
  hay: { w: 1, h: 1 }, haystack: { w: 2, h: 2 }, trough: { w: 2, h: 1 }, crate: { w: 1, h: 1 }, barrel: { w: 1, h: 1 },
  well: { w: 1, h: 1 }, cart: { w: 2, h: 1 }, scarecrow: { w: 1, h: 1 }, tree: { w: 1, h: 1 }, rock: { w: 1, h: 1 },
  // wood
  mill: { w: 5, h: 4 }, press: { w: 3, h: 3 }, mushroom: { w: 1, h: 1 }, log: { w: 2, h: 1 }, stump: { w: 1, h: 1 },
  pillar: { w: 1, h: 1 }, bigtree: { w: 2, h: 2 },
  // crater
  crystal: { w: 1, h: 1 }, bigcrystal: { w: 2, h: 2 }, boulder: { w: 2, h: 2 }, 'wreck-combine': { w: 4, h: 3 },
  'wreck-tractor': { w: 2, h: 2 }, 'wreck-silo': { w: 5, h: 2 }
};

/** Arenas are cleared slightly past the promised nine tiles so the promise survives rounding. */
const ARENA = 9.8;
const ROAD = 1.7;

interface Pt {
  x: number;
  y: number;
}

/** Smooth value noise, 0..1. */
function noise(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const h = (ix: number, iy: number): number => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = x - x0;
  const v = y - y0;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * su;
  const b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * su;
  return a + (b - a) * sv;
}

class Builder {
  readonly tiles: Uint8Array;
  /** Tiles that must stay walkable: arenas, roads, crossings. */
  readonly keep: Uint8Array;
  readonly props: Prop[] = [];

  constructor(readonly rng: Rng, readonly seed: number, readonly size: number) {
    this.tiles = new Uint8Array(size * size);
    this.keep = new Uint8Array(size * size);
  }

  get mid(): number {
    return this.size / 2;
  }

  in(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.size && ty < this.size;
  }

  get(tx: number, ty: number): number {
    return this.in(tx, ty) ? this.tiles[ty * this.size + tx] : Tile.void;
  }

  kept(tx: number, ty: number): boolean {
    return this.in(tx, ty) && this.keep[ty * this.size + tx] === 1;
  }

  disc(c: Pt, r: number, visit: (tx: number, ty: number, d: number) => void): void {
    for (let ty = Math.floor(c.y - r); ty <= c.y + r; ty += 1) {
      for (let tx = Math.floor(c.x - r); tx <= c.x + r; tx += 1) {
        const d = Math.hypot(tx + 0.5 - c.x, ty + 0.5 - c.y);
        if (d <= r && this.in(tx, ty)) visit(tx, ty, d);
      }
    }
  }

  reserve(c: Pt, r: number): void {
    this.disc(c, r, (tx, ty) => { this.keep[ty * this.size + tx] = 1; });
  }

  /** Soft-edged paint that never overwrites anything solid. */
  paint(c: Pt, r: number, tile: number): void {
    this.disc(c, r, (tx, ty, d) => {
      const i = ty * this.size + tx;
      if (blocksWalk(this.tiles[i]) || d > r - 0.9 + noise(this.seed + 5, tx * 0.6, ty * 0.6) * 1.4) return;
      this.tiles[i] = tile;
    });
  }

  border(depth: number, wobble: number): void {
    const n = this.size;
    const round = 13;
    for (let ty = 0; ty < n; ty += 1) {
      for (let tx = 0; tx < n; tx += 1) {
        const ex = Math.min(tx, n - 1 - tx);
        const ey = Math.min(ty, n - 1 - ty);
        let d = Math.min(ex, ey);
        if (ex < round && ey < round) d = round - Math.hypot(round - ex, round - ey);
        if (d < 1) this.tiles[ty * n + tx] = Tile.void;
        else if (d < depth + noise(this.seed + 11, tx * 0.23, ty * 0.23) * wobble) this.tiles[ty * n + tx] = Tile.wall;
      }
    }
  }

  /** Bends a walk through the points; the callback gets evenly spaced positions about half a tile apart. */
  walk(points: Pt[], visit: (p: Pt, along: number) => void): void {
    let along = 0;
    const at = (i: number): Pt => points[Math.max(0, Math.min(points.length - 1, i))];
    for (let i = 0; i < points.length - 1; i += 1) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const steps = Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) * 2);
      for (let s = 0; s < steps; s += 1) {
        const t = s / steps;
        const spline = (p0: number, p1: number, p2: number, p3: number): number =>
          0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
        visit({ x: spline(a.x, b.x, c.x, d.x), y: spline(a.y, b.y, c.y, d.y) }, along);
        along += 0.5;
      }
    }
  }

  road(from: Pt, via: Pt, to: Pt): void {
    const j = (p: Pt, k: number): Pt => ({ x: p.x + this.rng.range(-k, k), y: p.y + this.rng.range(-k, k) });
    this.walk([from, j(via, 2), to], (p) => {
      this.reserve(p, ROAD + 0.9);
      this.paint(p, ROAD, Tile.path);
    });
  }

  /** Is there room for a w*h footprint with `margin` clear tiles of walking space on every side? */
  fits(tx: number, ty: number, w: number, h: number, margin: number): boolean {
    for (let y = ty - margin; y < ty + h + margin; y += 1) {
      for (let x = tx - margin; x < tx + w + margin; x += 1) {
        if (blocksWalk(this.get(x, y))) return false;
        if (x >= tx && y >= ty && x < tx + w && y < ty + h && this.kept(x, y)) return false;
      }
    }
    return true;
  }

  put(kind: string, tx: number, ty: number, margin: number): boolean {
    const size = PROP_SIZE[kind];
    if (!this.fits(tx, ty, size.w, size.h, margin)) return false;
    for (let y = ty; y < ty + size.h; y += 1) {
      for (let x = tx; x < tx + size.w; x += 1) this.tiles[y * this.size + x] = Tile.wall;
    }
    this.dress(kind, tx + size.w / 2, ty + size.h / 2);
    return true;
  }

  /** Non-solid prop, or the visual half of a stamped one. Position in tiles. */
  dress(kind: string, x: number, y: number): void {
    this.props.push({
      kind, x: Math.round(x * TILE_SIZE), y: Math.round(y * TILE_SIZE), variant: Math.round(this.rng.next() * 1000) / 1000
    });
  }

  /** Tries spots spiralling out from the wanted one until the prop fits. */
  near(kind: string, x: number, y: number, spread: number, margin = 2): Pt | null {
    const size = PROP_SIZE[kind];
    for (let i = 0; i < 40; i += 1) {
      const r = (spread * i) / 40;
      const a = this.rng.range(0, Math.PI * 2);
      const tx = Math.round(x + Math.cos(a) * r - size.w / 2);
      const ty = Math.round(y + Math.sin(a) * r - size.h / 2);
      if (this.put(kind, tx, ty, margin)) return { x: tx + size.w / 2, y: ty + size.h / 2 };
    }
    return null;
  }

  /** A touching clump: piles of hay, stacked crates, crystal growths. */
  clump(kinds: string[], x: number, y: number, count: number): void {
    const first = this.near(kinds[0], x, y, 5, 2);
    if (!first) return;
    const sides = this.rng.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    for (let i = 0; i < Math.min(count - 1, 3); i += 1) {
      const kind = this.rng.pick(kinds);
      if (PROP_SIZE[kind].w > 1) continue;
      const tx = Math.floor(first.x) + sides[i][0];
      const ty = Math.floor(first.y) + sides[i][1];
      // Room on the far side is what matters; the near side is the clump itself.
      if (this.fits(tx + sides[i][0], ty + sides[i][1], 1, 1, 1) && this.fits(tx, ty, 1, 1, 0)) this.put(kind, tx, ty, 0);
    }
  }

  water(c: Pt, r: number): void {
    this.disc(c, r, (tx, ty, d) => {
      const i = ty * this.size + tx;
      if (this.keep[i] || blocksWalk(this.tiles[i])) return;
      if (d <= r - 1 + noise(this.seed + 23, tx * 0.45, ty * 0.45) * 1.5) this.tiles[i] = Tile.water;
    });
  }

  /** A run of fence that breaks for roads and for anything already standing there. */
  fence(x0: number, y0: number, x1: number, y1: number, gapEvery = 6, gap = 3): void {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const phase = this.rng.int(0, 2);
    for (let i = 0; i <= steps; i += 1) {
      if ((i + phase) % (gapEvery + gap) >= gapEvery) continue;
      const tx = Math.round(x0 + ((x1 - x0) * i) / Math.max(1, steps));
      const ty = Math.round(y0 + ((y1 - y0) * i) / Math.max(1, steps));
      if (this.kept(tx, ty) || blocksWalk(this.get(tx, ty))) continue;
      this.tiles[ty * this.size + tx] = Tile.fence;
    }
  }

  field(cx: number, cy: number, w: number, h: number): void {
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h / 2);
    for (let ty = y0; ty < y0 + h; ty += 1) {
      for (let tx = x0; tx < x0 + w; tx += 1) {
        const i = ty * this.size + tx;
        if (this.in(tx, ty) && this.tiles[i] === Tile.ground && !this.keep[i]) this.tiles[i] = Tile.tall;
      }
    }
    // Corners stay open on purpose: a fenced field must never be a pen.
    this.fence(x0 + 1, y0 - 2, x0 + w - 2, y0 - 2);
    this.fence(x0 + 1, y0 + h + 1, x0 + w - 2, y0 + h + 1);
    this.fence(x0 - 2, y0 + 1, x0 - 2, y0 + h - 2, 5, 4);
    this.fence(x0 + w + 1, y0 + 1, x0 + w + 1, y0 + h - 2, 5, 4);
  }

  scatter(kinds: string[], count: number, margin: number, accept: (x: number, y: number) => boolean = () => true): void {
    for (let i = 0; i < count; i += 1) {
      const x = this.rng.int(3, this.size - 4);
      const y = this.rng.int(3, this.size - 4);
      if (accept(x, y)) this.put(this.rng.pick(kinds), x, y, margin);
    }
  }

  /** Fills one-tile nooks and sealed pockets so nothing can spawn or get stuck in them. */
  tidy(from: Pt): void {
    const n = this.size;
    for (let changed = true; changed;) {
      changed = false;
      for (let ty = 1; ty < n - 1; ty += 1) {
        for (let tx = 1; tx < n - 1; tx += 1) {
          const i = ty * n + tx;
          if (blocksWalk(this.tiles[i]) || this.keep[i]) continue;
          const shut = +blocksWalk(this.tiles[i - 1]) + +blocksWalk(this.tiles[i + 1])
            + +blocksWalk(this.tiles[i - n]) + +blocksWalk(this.tiles[i + n]);
          if (shut < 3) continue;
          this.plug(i);
          changed = true;
        }
      }
    }
    const seen = new Uint8Array(n * n);
    const stack = [Math.floor(from.y) * n + Math.floor(from.x)];
    seen[stack[0]] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      for (const j of [i - 1, i + 1, i - n, i + n]) {
        if (seen[j] || blocksWalk(this.tiles[j])) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    for (let i = 0; i < n * n; i += 1) if (!seen[i] && !blocksWalk(this.tiles[i])) this.plug(i);
  }

  /** Match the neighbours: a nook in a pond becomes pond, anything else becomes wall. */
  private plug(i: number): void {
    const n = this.size;
    const wet = [i - 1, i + 1, i - n, i + n].filter((j) => this.tiles[j] === Tile.water).length;
    this.tiles[i] = wet >= 2 ? Tile.water : Tile.wall;
  }
}

interface Layout {
  spawn: Pt;
  shards: Pt[];
  boss: Pt;
}

/** Corner arenas joined to the middle and to each other: every fight has at least two ways out. */
function skeleton(b: Builder, spread: number, ring: number, middle: 'spawn' | 'boss'): Layout {
  const m = b.mid;
  const jitter = (): number => b.rng.range(-2, 2);
  const centre = { x: m + jitter() * 0.5, y: m + jitter() * 0.5 };
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({
    x: m + sx * spread + jitter(), y: m + sy * spread + jitter()
  }));
  for (const c of [centre, ...corners]) b.reserve(c, ARENA);
  for (const c of corners) b.road(centre, { x: (centre.x + c.x) / 2, y: (centre.y + c.y) / 2 }, c);
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 4; i += 1) {
    b.road(corners[i], { x: m + sides[i][0] * ring, y: m + sides[i][1] * ring }, corners[(i + 1) % 4]);
  }
  b.paint(centre, 5.5, Tile.path);
  const order = b.rng.shuffle([...corners]);
  return middle === 'spawn'
    ? { spawn: centre, boss: order[3], shards: order.slice(0, 3) }
    : { spawn: order[3], boss: centre, shards: order.slice(0, 3) };
}

/** The four pockets between corner arenas, where the set pieces live. */
function districts(b: Builder, out: number): Pt[] {
  const m = b.mid;
  return [{ x: m, y: m - out }, { x: m + out, y: m }, { x: m, y: m + out }, { x: m - out, y: m }];
}

function farm(b: Builder): Layout {
  b.border(2.2, 2.6);
  const plan = skeleton(b, 23, 13.5, 'spawn');
  const [yard, field, pond, meadow] = b.rng.shuffle(districts(b, 25));

  b.near('barn', yard.x, yard.y, 6, 3);
  b.near('silo', yard.x + 6, yard.y - 1, 5, 2);
  b.near('silo', yard.x + 6, yard.y + 3, 6, 2);
  b.near('coop', yard.x - 7, yard.y + 2, 7);
  b.near('tractor', yard.x - 2, yard.y + 6, 7);
  b.near('trough', yard.x + 3, yard.y + 6, 7);
  b.clump(['crate', 'barrel'], yard.x + 5, yard.y + 5, 3);
  b.paint(yard, 7, Tile.path);

  const wide = field.y !== b.mid;
  b.field(field.x, field.y - (wide ? 1 : 5), wide ? 17 : 11, wide ? 9 : 8);
  if (!wide) b.field(field.x, field.y + 7, 11, 7);
  b.near('windmill', field.x + (wide ? 11 : 0), field.y + (wide ? 2 : 1), 9);
  b.near('scarecrow', field.x - 2, field.y - 3, 4);
  b.near('cart', field.x - 6, field.y + 6, 8);

  b.water({ x: pond.x, y: pond.y }, 5.4);
  b.water({ x: pond.x + b.rng.range(2, 4), y: pond.y + b.rng.range(-2, 2) }, 4.2);
  b.near('well', pond.x - 8, pond.y + 3, 6);
  for (let i = 0; i < 4; i += 1) b.near('tree', pond.x + b.rng.range(-9, 9), pond.y + b.rng.range(-7, 7), 4);

  for (let i = 0; i < 9; i += 1) {
    const at = { x: meadow.x + b.rng.range(-9, 9), y: meadow.y + b.rng.range(-8, 8) };
    if (i < 3) b.near('haystack', at.x, at.y, 4);
    else b.clump(['hay'], at.x, at.y, b.rng.int(1, 3));
  }
  b.fence(meadow.x - 10, meadow.y - 8, meadow.x + 10, meadow.y - 8);
  b.fence(meadow.x - 10, meadow.y + 8, meadow.x + 10, meadow.y + 8);

  // Smallholdings between the spokes keep the middle distance from being bare lawn.
  for (let i = 0; i < 5; i += 1) {
    const a = b.rng.range(0, Math.PI * 2);
    b.field(b.mid + Math.cos(a) * b.rng.range(14, 30), b.mid + Math.sin(a) * b.rng.range(14, 30), b.rng.int(4, 7), b.rng.int(3, 5));
  }
  for (const c of [plan.boss, ...plan.shards]) {
    for (let i = 0; i < 3; i += 1) {
      const a = b.rng.range(0, Math.PI * 2);
      b.clump(b.rng.pick([['hay'], ['crate', 'barrel'], ['rock']]), c.x + Math.cos(a) * 11.5, c.y + Math.sin(a) * 11.5, 2);
    }
  }
  const grove = (x: number, y: number): boolean => noise(b.seed + 41, x * 0.13, y * 0.13) > 0.52;
  b.scatter(['tree'], 420, 2, grove);
  b.scatter(['rock', 'hay', 'tree', 'crate'], 70, 3);
  return plan;
}

function wood(b: Builder): Layout {
  b.border(2.4, 3.4);
  const m = b.mid;
  const plan = skeleton(b, 24, 18, 'spawn');

  // The creek hugs one side of the clearing. Roads were reserved first, so each road it meets becomes a crossing.
  const turn = b.rng.int(0, 3);
  const spin = (x: number, y: number): Pt => {
    let p = { x, y };
    for (let i = 0; i < turn; i += 1) p = { x: -p.y, y: p.x };
    return { x: p.x + m, y: p.y + m };
  };
  const creek = [spin(2, -m), spin(-5, -25), spin(-12.6, -12), spin(-13.4, 0), spin(-12.6, 12), spin(-5, 25), spin(1, m)];
  b.walk(creek, (p, along) => {
    if (along > 4 && along % 15 === 0) b.reserve(p, 1.9);
  });
  b.walk(creek, (p) => b.water(p, 2.1));

  const [d0, d1, d2, d3] = [spin(6, -26), spin(26, 0), spin(6, 26), spin(-27, 0)];
  b.near('mill', d0.x, d0.y, 8, 2);
  b.clump(['crate', 'barrel'], d0.x + 5, d0.y + 3, 3);
  b.near('log', d0.x - 3, d0.y + 5, 6);

  b.near('press', d1.x, d1.y, 6, 2);
  b.near('cart', d1.x + 4, d1.y + 4, 6);
  b.clump(['barrel', 'crate'], d1.x - 4, d1.y + 3, 3);
  b.clump(['barrel'], d1.x + 3, d1.y - 4, 3);

  // A roofless chapel: broken stone walls round a clearing, mushrooms where the pews were.
  b.fence(d2.x - 7, d2.y - 6, d2.x + 7, d2.y - 6, 5, 3);
  b.fence(d2.x - 7, d2.y + 5, d2.x + 7, d2.y + 5, 5, 3);
  b.fence(d2.x - 8, d2.y - 4, d2.x - 8, d2.y + 3, 3, 3);
  b.fence(d2.x + 8, d2.y - 4, d2.x + 8, d2.y + 3, 3, 3);
  for (const [ox, oy] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) b.near('pillar', d2.x + ox, d2.y + oy, 2);

  b.near('bigtree', d3.x, d3.y, 5, 3);
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2;
    b.near('mushroom', d3.x + Math.cos(a) * 6, d3.y + Math.sin(a) * 6, 2);
  }
  for (let i = 0; i < 5; i += 1) b.near('bigtree', b.rng.range(8, b.size - 8), b.rng.range(8, b.size - 8), 8, 3);
  for (let i = 0; i < 4; i += 1) {
    const x = b.rng.range(10, b.size - 18);
    const y = b.rng.range(10, b.size - 10);
    b.fence(x, y, x + b.rng.int(5, 9), y, 4, 3);
  }
  const grove = (x: number, y: number): boolean => noise(b.seed + 41, x * 0.12, y * 0.12) > 0.42;
  b.scatter(['tree'], 700, 2, grove);
  b.scatter(['tree', 'mushroom', 'stump', 'rock', 'log'], 160, 2);
  for (let i = 0; i < 90; i += 1) {
    b.paint({ x: b.rng.range(4, b.size - 4), y: b.rng.range(4, b.size - 4) }, b.rng.range(1.5, 3), Tile.tall);
  }
  return plan;
}

function crater(b: Builder): Layout {
  b.border(2.2, 3.2);
  const m = b.mid;
  const plan = skeleton(b, 23.5, 19, 'boss');
  const c = plan.boss;

  // Wrecks go down first and hold a clear apron, so no ridge can pin one shut.
  const wrecks = districts(b, 27);
  b.rng.shuffle(wrecks);
  for (const [i, kind] of ['wreck-combine', 'wreck-silo', 'wreck-tractor', 'wreck-tractor'].entries()) {
    const at = b.near(kind, wrecks[i].x, wrecks[i].y, 9, 2);
    if (at) b.reserve(at, PROP_SIZE[kind].w / 2 + 2.5);
  }

  // Shock ridges. Arcs are short enough to run round, and the inner ring always leaves four wide mouths.
  for (const [radius, arcs] of [[13.6, 6], [23, 9], [31, 12]]) {
    const start = b.rng.range(0, Math.PI * 2);
    for (let k = 0; k < arcs; k += 1) {
      const span = (Math.PI * 2) / arcs;
      const open = 5.5 / radius;
      const a1 = start + (k + 1) * span - open;
      for (let a = start + k * span; a < a1; a += 0.35 / radius) {
        const edge = Math.min(a - start - k * span, a1 - a) * radius;
        const thick = Math.min(1.35, 0.5 + edge * 0.35);
        const r = radius + (noise(b.seed + 7, Math.cos(a) * 4 + 9, Math.sin(a) * 4 + 9) - 0.5) * 3;
        b.disc({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }, thick, (tx, ty) => {
          if (!b.kept(tx, ty) && !blocksWalk(b.get(tx, ty))) b.tiles[ty * b.size + tx] = Tile.wall;
        });
      }
    }
  }

  // Fissures bleed outwards between the ridges.
  for (let i = 0; i < 15; i += 1) {
    const a = (i / 15) * Math.PI * 2 + b.rng.range(-0.15, 0.15);
    let r = b.rng.pick([15.5, 16, 24.5, 25]);
    let drift = a;
    for (let s = b.rng.int(5, 9); s > 0; s -= 0.5) {
      drift += b.rng.range(-0.035, 0.035);
      r += 0.5;
      const tx = Math.floor(c.x + Math.cos(drift) * r);
      const ty = Math.floor(c.y + Math.sin(drift) * r);
      if (b.get(tx, ty) === Tile.water || b.fits(tx, ty, 1, 1, 1) || nearOwnFissure(b, tx, ty)) {
        if (!b.kept(tx, ty) && !blocksWalk(b.get(tx, ty))) b.tiles[ty * b.size + tx] = Tile.water;
      }
    }
  }

  for (let i = 0; i < 16; i += 1) {
    const a = b.rng.range(0, Math.PI * 2);
    const r = b.rng.range(12, 37);
    b.clump(['crystal'], m + Math.cos(a) * r, m + Math.sin(a) * r, b.rng.int(1, 4));
  }
  b.scatter(['bigcrystal', 'boulder'], 60, 2);
  b.scatter(['rock', 'crystal', 'rock'], 130, 2);
  for (let i = 0; i < 60; i += 1) {
    b.paint({ x: b.rng.range(4, b.size - 4), y: b.rng.range(4, b.size - 4) }, b.rng.range(1.5, 3.2), Tile.tall);
  }
  return plan;
}

/** A crack may touch itself but nothing else. */
function nearOwnFissure(b: Builder, tx: number, ty: number): boolean {
  let water = 0;
  for (let y = ty - 1; y <= ty + 1; y += 1) {
    for (let x = tx - 1; x <= tx + 1; x += 1) {
      const t = b.get(x, y);
      if (t === Tile.water) water += 1;
      else if (blocksWalk(t)) return false;
    }
  }
  return water > 0 && water < 4;
}

export function generateLevel(seed: number, stage: number): LevelData {
  const { biome } = STAGES[stage];
  const mixed = (Math.imul(seed ^ 0x9e3779b9, 2654435761) + stage * 7919) >>> 0;
  const b = new Builder(new Rng(mixed), mixed, { farm: 80, wood: 84, crater: 82 }[biome]);
  const plan = { farm, wood, crater }[biome](b);
  b.tidy(plan.spawn);
  const world = (p: Pt): Pt => ({ x: Math.round(p.x * TILE_SIZE), y: Math.round(p.y * TILE_SIZE) });
  return {
    seed, stage, biome, width: b.size, height: b.size, tiles: Array.from(b.tiles), props: b.props,
    spawn: world(plan.spawn), shards: plan.shards.map(world), bossArena: world(plan.boss)
  };
}
