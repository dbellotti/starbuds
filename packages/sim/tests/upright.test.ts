import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MIN_VIEW_WIDTH, couchCentre, couchSpan } from '@starbuds/shared';

import { fatten, makeWorld, run } from './foes.helpers.ts';
import type { World } from '../src/world.ts';

/** The camera of render/cameraRig.ts, written out again so that a change to either side shows up here. */
function onScreen(w: World, aspect: number, x: number, y: number): boolean {
  const pitch = (55 * Math.PI) / 180;
  const half = Math.tan((30 * Math.PI) / 360);
  const crew = w.players.filter((p) => p.status !== 'dead');
  const at = couchCentre(crew);
  const distance = Math.max(couchSpan(crew, aspect), MIN_VIEW_WIDTH / aspect) / 2 / half;
  const up = at.y - y;
  const depth = distance + up * Math.cos(pitch);
  return Math.abs(up * Math.sin(pitch)) < depth * half && Math.abs(x - at.x) < depth * half * aspect;
}

/** Where enemies stood on the first tick they existed, or were moved to by the director. */
function arrivals(aspect: number, told: boolean, classes: Array<'frog' | 'hen'>, seed: number): { inSight: number; total: number } {
  const w = makeWorld({ seed, stage: 1, classes, quiet: false });
  w.players.forEach((p, i) => {
    fatten(p);
    p.screen = classes.length > 1 ? 99 : 0;
    p.x += i * 300;
    if (told) p.aspect = aspect;
  });
  const last = new Map<number, { x: number; y: number }>();
  let [inSight, total] = [0, 0];
  run(w, 60, () => {
    for (const e of w.enemies) {
      const was = last.get(e.id);
      // Foxes blink around their prey; that is an attack, not an arrival.
      if (!was || (e.kind !== 'fox' && Math.hypot(e.x - was.x, e.y - was.y) > 150)) {
        total += 1;
        if (onScreen(w, aspect, e.x, e.y)) inSight += 1;
      }
      last.set(e.id, { x: e.x, y: e.y });
    }
  });
  return { inSight, total };
}

for (const [name, classes, aspect] of [
  ['alone', ['frog'], 834 / 1178], ['two on one screen', ['frog', 'hen'], 834 / 1178], ['a squarer tablet', ['frog'], 1032 / 1344]
] as Array<[string, Array<'frog' | 'hen'>, number]>) {
  test(`held upright, ${name}: enemies arrive from outside the picture, and as many of them`, () => {
    let [popped, now, before, count] = [0, 0, 0, 0];
    for (const seed of [3, 7, 11, 19]) {
      const untold = arrivals(aspect, false, classes, seed);
      const told = arrivals(aspect, true, classes, seed);
      popped += untold.inSight;
      before += untold.total;
      now += told.inSight;
      count += told.total;
    }
    assert.ok(popped > 0, 'the sideways check alone lets them appear in sight, or this test proves nothing');
    assert.equal(now, 0);
    assert.ok(count > before * 0.7, `${count} arrivals against ${before}`);
  });
}
