import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SHARD_SECONDS } from '@starbuds/shared';

import { bossOf, fatten, makeWorld, run } from './foes.helpers.ts';
import { damageEnemy, damagePlayer } from '../src/combat.ts';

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

test('each stage keeps its own record of time, damage and who hurt whom', () => {
  const w = makeWorld({ classes: ['hen', 'frog'] });
  const [a, b] = w.players;
  w.players.forEach(fatten);
  run(w, 3.2);
  run(w, 5);
  damagePlayer(w, a, 7, null, a.x, a.y, 'trap');
  w.stage.shards.forEach((s) => (s.done = true));
  run(w, 0.1);
  const boss = bossOf(w);
  assert.ok(boss);
  run(w, 4);
  a.iframes = b.iframes = a.dashT = b.dashT = 0;
  const before = b.totals.taken;
  damagePlayer(w, b, 9, boss, b.x, b.y);
  assert.ok(b.totals.taken > before);
  assert.ok((b.records[0].hurtBy[boss.kind] ?? 0) > 0);
  damageEnemy(w, boss, boss.maxHp / 4, { source: a.id, via: 'primary' });
  run(w, 0.1);
  const { bossLeft } = w.summary().players[0].stages[0];
  assert.ok(bossLeft > 0 && bossLeft < 1);
  damageEnemy(w, boss, 1e9, { source: a.id, via: 'primary' });
  w.players.forEach((p) => (p.x = boss.x));
  run(w, 60, () => {
    const { rift } = w.stage;
    if (rift) w.players.forEach((p) => Object.assign(p, { x: rift.x, y: rift.y }));
    return w.stage.index === 1;
  });
  run(w, 6);
  const [one, two] = w.summary().players[0].stages;
  assert.deepEqual([one.stage, one.cleared, two.stage, two.cleared], [0, true, 1, false]);
  assert.ok(one.huntSeconds >= 5 && one.bossSeconds >= 4 && two.bossSeconds === 0);
  assert.deepEqual([one.bossLeft, two.bossLeft], [0, 1]);
  assert.ok(one.damage > two.damage);
  for (const p of w.players) {
    const sum = (pick: (r: typeof p.records[number]) => number): number => p.records.reduce((n, r) => n + pick(r), 0);
    assert.ok(Math.abs(sum((r) => r.taken) - p.totals.taken) < 1e-6);
    assert.ok(Math.abs(sum((r) => r.damage) - p.totals.damage) < 1e-3);
    assert.ok(Math.abs(sum((r) => Object.values(r.hurtBy).reduce((x, y) => x + y, 0)) - p.totals.taken) < 1e-6);
  }
});
