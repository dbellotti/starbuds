import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLASS_IDS } from '@starbuds/shared';

import { bossHpFactor, damageFactor, hpFactor, poisonFactor } from '../src/enemies/spawn';
import { World } from '../src/world';

const factors = (night: number, stage: number, players: number): number[] => {
  const w = new World({
    seed: 3, night, solo: players === 1, players: CLASS_IDS.slice(0, players).map((classId, i) => ({ id: i + 1, name: 'x', classId, ranks: {} }))
  });
  w.stage.index = stage;
  w.stage.threat = 2;
  return [hpFactor(w), damageFactor(w), bossHpFactor(w), poisonFactor(w)];
};

test('only the farm on Night 1 is gentle, alone or together', () => {
  for (const players of [1, 2, 4]) {
    const farm = factors(1, 0, players);
    const orchard = factors(1, 1, players);
    const second = factors(2, 0, players);
    farm.forEach((v, i) => assert.ok(v < orchard[i] && v < second[i], `${players} players, factor ${i}`));
  }
  const alone = [1.54, 2.9, 1, 0.45];
  factors(1, 1, 1).forEach((v, i) => assert.ok(Math.abs(v - alone[i]) < 1e-9, 'the orchard is as it was'));
});
