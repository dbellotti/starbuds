import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyInput, emptyProfile, type EnemySnap, type PlayerInput, type RoomState, type Snapshot } from '@starbuds/shared';

import { sceneOf } from '../src/audio/scene';
import { DEFAULT_SETTINGS, type RenderFrame } from '../src/contracts';
import { Assist } from '../src/input/assist';
import { cleanProfile, cleanSettings } from '../src/storage';

test('a broken save becomes a clean one, and a good one survives', () => {
  assert.deepEqual(cleanProfile({}), emptyProfile());
  const mess = cleanProfile({ stardust: 'NaN', ranks: { grain: -4, silo: 2, x: {} }, nightUnlocked: null, runs: Infinity, bestByClass: 7 });
  assert.deepEqual(mess, { ...emptyProfile(), ranks: { silo: 2 } });
  const good = { ...emptyProfile(), stardust: 40, nightUnlocked: 3, wins: 2, bestByClass: { hen: 12 } };
  assert.deepEqual(cleanProfile({ ...good }), good);
});

test('settings keep only values of the right kind and range', () => {
  assert.deepEqual(cleanSettings({ master: 'loud', quality: 'ultra', screenShake: null }), DEFAULT_SETTINGS);
  const s = cleanSettings({ master: 55, music: 0.2, quality: 'low', autoFire: true });
  assert.deepEqual([s.master, s.music, s.quality, s.autoFire], [1, 0.2, 'low', true]);
});

const foe = (id: number, x: number, y = 0): EnemySnap => ({ id, kind: 'crow', x, y, scale: 1, action: 'move' }) as EnemySnap;
const view = (...enemies: EnemySnap[]): RenderFrame =>
  ({ localId: 1, snapshot: { players: [{ id: 1, x: 0, y: 0, status: 'alive' }], enemies } }) as unknown as RenderFrame;
const input = (part: Partial<PlayerInput>): PlayerInput => ({ ...emptyInput(), ax: 999, ay: 999, ...part });

test('assist aims for hands that cannot, and never for hands that are aiming', () => {
  const crowd = view(foe(5, 100), foe(6, -60));
  const keys = input({ primary: true });
  new Assist().apply(keys, crowd, 'kbm', false, false, 'hen');
  assert.deepEqual([keys.ax, keys.ay], [-60, 0]);
  const mouse = input({ primary: true });
  new Assist().apply(mouse, crowd, 'kbm', true, false, 'hen');
  assert.deepEqual([mouse.ax, mouse.ay], [999, 999]);
});

test('auto attack fires in reach only, and leaves the aim to a moving mouse', () => {
  const near = input({});
  new Assist().apply(near, view(foe(5, 100)), 'kbm', true, true, 'hen');
  assert.deepEqual([near.primary, near.ax], [true, 999]);
  const far = input({});
  new Assist().apply(far, view(foe(5, 900)), 'kbm', true, true, 'hen');
  assert.equal(far.primary, false);
});

test('the music follows the run, and the last boss ends in victory rather than back in the crater', () => {
  const room = (phase: string, victory = false): RoomState => ({ phase, summary: { victory } }) as unknown as RoomState;
  const at = (index: number, phase: string): Snapshot => ({ stage: { index, phase } }) as unknown as Snapshot;
  assert.equal(sceneOf(null, null), 'title');
  assert.equal(sceneOf(room('lobby'), null), 'lobby');
  assert.equal(sceneOf(room('playing'), at(0, 'hunt')), 'farm');
  assert.equal(sceneOf(room('playing'), at(1, 'boss')), 'boss');
  assert.equal(sceneOf(room('playing'), at(1, 'cleared')), 'wood');
  assert.equal(sceneOf(room('playing'), at(2, 'cleared')), 'victory');
  assert.equal(sceneOf(room('summary'), null), 'defeat');
  assert.equal(sceneOf(room('summary', true), null), 'victory');
});
