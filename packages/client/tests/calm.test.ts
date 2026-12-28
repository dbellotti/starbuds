import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Calm, overHero } from '../src/render/calm';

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
