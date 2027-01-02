import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { EnemySnap, PlayerSnap } from '@starbuds/shared';

import { player } from '../dev/fake';
import { canCashIn, countsBleeds } from '../src/contracts';

const foe = (over: Partial<EnemySnap> = {}): EnemySnap => ({
  id: 9, kind: 'howler', x: 100, y: 0, vx: 0, vy: 0, aim: 0, hp: 1, shield: 0, action: 'move', actionT: 0, awakened: false,
  elite: false, affixes: [], scale: 1, slowed: false, bleeds: 5, phase: 0, ...over
});
const vesper = (over: Partial<PlayerSnap> = {}): PlayerSnap => player(1, { x: 0, y: 0, ...over });
const RAKE = ['bat.rend.1'];
const FULL = ['bat.rend.1', 'bat.rend.2', 'bat.rend.3', 'bat.rend.4'];

test('bleeds are counted on bosses only, and only for a hero who causes them', () => {
  assert.equal(countsBleeds(RAKE, foe({ bleeds: 1 })), true);
  assert.equal(countsBleeds(RAKE, foe({ bleeds: 0 })), false);
  assert.equal(countsBleeds(RAKE, foe({ kind: 'fox', elite: true })), false);
  assert.equal(countsBleeds(['hen.storm.1', 'bat.shadow.1'], foe()), false);
});

test('the dive cue needs Exsanguinate, five bleeds, a ready dive and a boss in reach', () => {
  assert.equal(canCashIn(vesper(), FULL, foe()), true);
  assert.equal(canCashIn(vesper(), RAKE, foe()), false);
  assert.equal(canCashIn(vesper(), FULL, foe({ bleeds: 4 })), false);
  assert.equal(canCashIn(vesper(), FULL, foe({ kind: 'fox' })), false);
  assert.equal(canCashIn(vesper({ secondaryCd: 1 }), FULL, foe()), false);
  assert.equal(canCashIn(vesper({ status: 'downed' }), FULL, foe()), false);
  assert.equal(canCashIn(vesper(), FULL, foe({ x: 400 })), false);
});
