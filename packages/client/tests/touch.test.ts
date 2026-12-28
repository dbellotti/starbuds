import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyInput, type PlayerInput } from '@starbuds/shared';

import { TouchState } from '../src/input/touchState';

const hero = { x: 100, y: 100 };
const read = (t: TouchState, now = 0): PlayerInput => {
  const input = emptyInput();
  t.sample(input, hero, now);
  return input;
};

test('the left thumb walks: nothing for a resting thumb, full speed soon after, never more', () => {
  const t = new TouchState();
  t.down(1, 'move', 80, 300);
  t.move(1, 84, 300);
  assert.equal(read(t).mx, 0);
  t.move(1, 80, 340);
  assert.deepEqual([read(t).mx, Math.round(read(t).my * 100)], [0, 100]);
  t.move(1, 300, 520);
  const far = read(t);
  assert.ok(Math.abs(Math.hypot(far.mx, far.my) - 1) < 1e-9);
  t.up(1, 0);
  assert.deepEqual([read(t).mx, read(t).my], [0, 0]);
});

test('the stick follows a thumb that wanders, so turning back is immediate', () => {
  const t = new TouchState();
  t.down(1, 'move', 100, 100);
  t.move(1, 400, 100);
  t.move(1, 300, 100);
  assert.equal(read(t).mx, -1);
});

test('walk, dash and a skill work at the same time', () => {
  const t = new TouchState();
  t.down(1, 'move', 80, 300);
  t.move(1, 140, 300);
  t.down(2, 'dash', 700, 300);
  t.up(2, 5);
  t.down(3, 'secondary', 600, 300);
  t.up(3, 10);
  const input = read(t, 12);
  assert.deepEqual([input.mx, input.dash, input.secondary, input.ultimate], [1, true, true, false]);
  assert.equal(read(t, 14).dash, false, 'one tap, one dash');
  assert.equal(read(t, 500).secondary, false);
});

test('a tapped skill leaves the aim to the assist, a dragged one aims itself', () => {
  const t = new TouchState();
  t.down(1, 'secondary', 600, 300);
  assert.equal(read(t).secondary, false, 'acts on release');
  t.up(1, 0);
  assert.equal(t.aiming(1), false);

  t.down(2, 'secondary', 600, 300);
  t.move(2, 600, 200);
  assert.ok(t.preview());
  assert.equal(t.aiming(200), false, 'attacks go on while choosing');
  t.up(2, 200);
  assert.equal(t.aiming(210), true);
  const input = read(t, 210);
  assert.equal(input.secondary, true);
  assert.ok(input.ax === hero.x && input.ay < hero.y - 200);
  assert.ok(read(t, 300).secondary, 'held long enough for a 30 Hz tick to see it');
});

test('dragging a skill back to its button, or losing the finger, calls it off', () => {
  const t = new TouchState();
  t.down(1, 'ultimate', 600, 300);
  t.move(1, 500, 300);
  t.move(1, 602, 301);
  t.up(1, 0);
  assert.equal(read(t, 1).ultimate, false);
  t.down(2, 'ultimate', 600, 300);
  t.cancel(2);
  assert.equal(read(t, 1).ultimate, false);
});

test('the free space on the right aims and fires by hand', () => {
  const t = new TouchState();
  t.down(1, 'aim', 600, 100);
  assert.equal(read(t).primary, false);
  t.move(1, 680, 100);
  const input = read(t);
  assert.ok(input.primary && t.aiming(0) && input.ax > hero.x + 200 && input.ay === hero.y);
  assert.equal(t.down(2, 'aim', 610, 100), false, 'one thumb per job');
});
