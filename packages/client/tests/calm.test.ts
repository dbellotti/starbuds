import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Calm, concern, hush, landing, modest, overHero, reach } from '../src/render/calm';

const run = (effects: number, seconds: number, calm = new Calm()): Calm => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    for (let i = 0; i < effects; i += 1) calm.weigh(90, 0.3);
    calm.settle(1 / 60);
  }
  return calm;
};

test('a hit or two keeps its full weight', () => {
  assert.equal(run(1, 1).level, 1);
  assert.equal(run(2, 1).level, 1);
});

test('a busy build is turned down, but never off', () => {
  assert.ok(run(6, 1).level < 0.6);
  assert.ok(run(100, 3).level >= 0.3 - 1e-9);
});

test('it calms down fast and comes back slowly', () => {
  const calm = run(30, 0.25);
  assert.ok(calm.level < 0.35);
  run(0, 0.1, calm);
  assert.ok(calm.level < 0.6);
  run(0, 3, calm);
  assert.ok(calm.level > 0.95);
});

test('effects on top of the hero thin out, distant ones do not', () => {
  assert.equal(overHero(0, 60), 0.25);
  assert.equal(overHero(300, 60), 1);
});

const zone = { kind: 'warn-circle' as const, x: 0, y: 0, radius: 50, angle: 0, length: 0, width: 0 };

test('reach is zero wherever a zone would hurt, and grows outside it', () => {
  assert.equal(reach(zone, 30, 0), 0);
  assert.equal(reach(zone, 150, 0), 100);
  const line = { ...zone, kind: 'warn-line' as const, length: 200, width: 20 };
  assert.equal(reach(line, 190, 5), 0);
  assert.equal(reach(line, 100, 40), 30);
  assert.equal(reach(line, -60, 0), 50);
  const ring = { ...zone, kind: 'warn-ring' as const, radius: 200, width: 60 };
  assert.equal(reach(ring, 170, 0), 0);
  assert.equal(reach(ring, 0, 0), 140);
  const cone = { ...zone, kind: 'warn-cone' as const, length: 100, width: 1 };
  assert.equal(reach(cone, 80, 10), 0);
  assert.ok(reach(cone, -80, 0) > 70);
});

test('danger in dodging distance is drawn in full, and distant danger never disappears', () => {
  assert.equal(concern(0), 1);
  assert.equal(concern(100), 1);
  assert.ok(concern(5000) >= 0.4 - 1e-9);
});

test('friends step back the more of them there are, but never vanish', () => {
  assert.equal(modest(0), 1);
  assert.ok(modest(1) < 0.75 && modest(2) < modest(1) && modest(3) < modest(2));
  assert.ok(modest(9) >= 0.4);
});

test('a warning that would hit you is never turned down, and every warning is at full strength as it lands', () => {
  for (const left of [0, 0.1, 0.3, 0.6, 1]) assert.equal(hush(0, left), 1);
  for (const far of [0, 50, 500]) assert.equal(hush(far, 0.1), 1);
  assert.ok(hush(500, 1) >= 0.85 - 1e-9);
});

test('a warning flashes only at the end', () => {
  assert.equal(landing(0.35), 0);
  assert.equal(landing(0.05), 1);
  assert.ok(landing(0.2) > landing(0.3));
});
