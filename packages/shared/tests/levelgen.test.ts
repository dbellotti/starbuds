import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PROP_SIZE, TILE_SIZE, Tile, blocksWalk, circleBlocked, generateLevel, type LevelData } from '../src/index';

const SEEDS = 300;
const levels: LevelData[] = [];
const times: number[] = [];
for (let stage = 0; stage < 3; stage += 1) generateLevel(999, stage); // warm up the JIT
for (let seed = 1; seed <= SEEDS; seed += 1) {
  for (let stage = 0; stage < 3; stage += 1) {
    const from = performance.now();
    levels.push(generateLevel(seed * 7717, stage));
    times.push(performance.now() - from);
  }
}
const tag = (l: LevelData): string => `${l.biome} seed ${l.seed}`;

/** Flood fill for a circular body, testing the real collision code on a half-tile lattice. */
function flood(l: LevelData, r: number): (x: number, y: number) => boolean {
  const step = TILE_SIZE / 2;
  const w = l.width * 2;
  const seen = new Uint8Array(w * l.height * 2);
  const key = (x: number, y: number): number => Math.round(y / step) * w + Math.round(x / step);
  const stack = [key(l.spawn.x, l.spawn.y)];
  seen[stack[0]] = 1;
  while (stack.length > 0) {
    const i = stack.pop() as number;
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (seen[j] || circleBlocked(l, (j % w) * step, Math.floor(j / w) * step, r)) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  return (x, y) => seen[key(x, y)] === 1;
}

test('spawn, shards and boss arena connect for a radius-20 body, and for the largest boss', () => {
  for (const l of levels) {
    for (const r of [20, 40]) {
      const reach = flood(l, r);
      for (const p of [...l.shards, l.bossArena]) assert.ok(reach(p.x, p.y), `${tag(l)} r=${r}`);
    }
  }
});

test('arenas are clear for nine tiles', () => {
  for (const l of levels) {
    for (const p of [l.spawn, l.bossArena, ...l.shards]) assert.ok(!circleBlocked(l, p.x, p.y, 9 * TILE_SIZE), tag(l));
  }
});

test('shards are far apart and spread around the map', () => {
  for (const l of levels) {
    const spots = [l.spawn, ...l.shards];
    for (let i = 0; i < 4; i += 1) {
      for (let j = i + 1; j < 4; j += 1) {
        const d = Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y);
        assert.ok(d > 26 * TILE_SIZE, `${tag(l)} ${i}-${j} ${d}`);
      }
    }
  }
});

test('no walkable tile is sealed off, and most of the map is open', () => {
  for (const l of levels) {
    const seen = new Set<number>();
    const stack = [Math.floor(l.spawn.y / TILE_SIZE) * l.width + Math.floor(l.spawn.x / TILE_SIZE)];
    seen.add(stack[0]);
    while (stack.length > 0) {
      const i = stack.pop() as number;
      for (const j of [i - 1, i + 1, i - l.width, i + l.width]) {
        if (!seen.has(j) && !blocksWalk(l.tiles[j])) {
          seen.add(j);
          stack.push(j);
        }
      }
    }
    const open = l.tiles.filter((t) => !blocksWalk(t)).length;
    assert.equal(seen.size, open, tag(l));
    assert.ok(open / l.tiles.length > 0.6, `${tag(l)} open ${open / l.tiles.length}`);
  }
});

test('solid props are stamped, and landmarks nearly always find a home', () => {
  const found = new Map<string, number>();
  for (const l of levels) {
    for (const p of l.props) {
      const size = PROP_SIZE[p.kind];
      if (!size) continue;
      const x0 = Math.round(p.x / TILE_SIZE - size.w / 2);
      const y0 = Math.round(p.y / TILE_SIZE - size.h / 2);
      for (let y = y0; y < y0 + size.h; y += 1) {
        for (let x = x0; x < x0 + size.w; x += 1) assert.equal(l.tiles[y * l.width + x], Tile.wall, `${tag(l)} ${p.kind}`);
      }
    }
    for (const kind of new Set(l.props.map((p) => p.kind))) found.set(kind, (found.get(kind) ?? 0) + 1);
  }
  for (const kind of ['barn', 'silo', 'windmill', 'tractor', 'coop', 'mill', 'press', 'wreck-combine', 'wreck-silo']) {
    assert.ok((found.get(kind) ?? 0) >= SEEDS * 0.97, `${kind}: ${found.get(kind)}`);
  }
});

test('deterministic, and fast', () => {
  for (const l of levels.slice(0, 30)) assert.deepEqual(generateLevel(l.seed, l.stage), l);
  const sorted = [...times].sort((a, b) => a - b);
  const p99 = sorted[Math.floor(sorted.length * 0.99)];
  console.log(`levelgen ms: median ${sorted[sorted.length >> 1].toFixed(2)}, p99 ${p99.toFixed(2)}, max ${sorted.at(-1)?.toFixed(2)}`);
  // The median, because the slowest few measure how busy the machine is.
  assert.ok(sorted[sorted.length >> 1] < 15);
});
