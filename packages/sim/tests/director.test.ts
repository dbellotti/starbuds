import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SHARD_SECONDS } from '@starbuds/shared';

import { bossOf, fatten, makeWorld, run } from './foes.helpers.ts';
import { damageEnemy } from '../src/combat.ts';

test('an idle friend holds the rift up for a while, not for ever', () => {
  const w = makeWorld({ classes: ['hen', 'frog'] });
  const [a, b] = w.players;
  w.players.forEach(fatten);
  run(w, 3.2);
  w.stage.shards.forEach((s) => (s.done = true));
  run(w, 0.1);
  const boss = bossOf(w);
  assert.ok(boss);
  damageEnemy(w, boss, 1e9, { source: a.id, via: 'primary' });
  run(w, 3);
  const { rift } = w.stage;
  assert.ok(rift);
  b.x = rift.x + 300;
  a.x = rift.x;
  a.y = rift.y;
  run(w, 30);
  assert.equal(w.stage.index, 0);
  run(w, 20, () => w.stage.index === 1);
  assert.equal(w.stage.index, 1);
});

test('a shard pays stardust to everyone', () => {
  const w = makeWorld({ classes: ['hen', 'frog'] });
  w.mem.quiet = 1;
  w.players.forEach(fatten);
  run(w, 3.2);
  const [shard] = w.stage.shards;
  w.players[0].x = shard.x;
  w.players[0].y = shard.y;
  run(w, SHARD_SECONDS * 2, () => shard.done);
  assert.ok(shard.done);
  for (const p of w.players) assert.ok(p.totals.stardust > 0);
});
