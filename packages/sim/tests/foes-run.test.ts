import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ClassId } from '@starbuds/shared';
import { STAGES, circleBlocked } from '@starbuds/shared';

import { assertSane, bossOf, fatten, makeWorld, run } from './foes.helpers.ts';
import { BOT_SKILL, botDraft, botInput } from '../src/bot.ts';
import { damageEnemy } from '../src/combat.ts';
import { HEART_RANGE } from '../src/enemies/heart.ts';
import { FlowField } from '../src/enemies/nav.ts';
import { spawnGroup } from '../src/enemies/waves.ts';
import { World } from '../src/world.ts';

function playBots(w: World, maxSeconds: number, each?: () => void): void {
  while (!w.outcome && w.time < maxSeconds) {
    for (const p of w.players) w.setInput(p.id, botInput(w, p.id));
    w.step();
    each?.();
  }
}

for (const stage of STAGES) {
  test(`${stage.boss}: at least 4 attacks, every phase, dies and clears the field`, () => {
    const w = makeWorld({ stage: stage.index });
    const p = w.players[0];
    fatten(p);
    run(w, 3.2);
    w.stage.shards.forEach((s) => (s.done = true));
    run(w, 0.1);
    const boss = bossOf(w);
    assert.ok(boss && w.stage.phase === 'boss');
    p.x = w.level.bossArena.x + 90;
    p.y = w.level.bossArena.y;
    const phases = new Set<number>();
    const attacks = new Set<number>();
    const perPhase = boss.maxHp / 70 / 30;
    let hurtAt = -1;
    run(w, 200, () => {
      assertSane(w);
      if (boss.mem.pat) attacks.add(boss.mem.pat);
      phases.add(boss.phase);
      if (hurtAt < 0 && p.totals.taken > 0) hurtAt = w.time;
      damageEnemy(w, boss, perPhase, { source: 0, via: 'dot' });
      return boss.dead;
    });
    assert.ok(boss.dead, 'survived');
    assert.deepEqual([...phases].sort(), stage.boss === 'heart' ? [0, 1, 2] : [0, 1]);
    assert.ok(attacks.size >= 4, `only used ${[...attacks].join(', ')}`);
    assert.ok(hurtAt > 0, 'never hurt a player who stood still');
    run(w, 0.1);
    assert.equal(w.stage.phase, 'cleared');
    assert.equal(w.enemies.filter((e) => !e.dead).length, 0);
    assert.ok(!w.zones.some((z) => z.hostile) && !w.projectiles.some((s) => s.hostile));
  });
}

test('stage flow: intro, shards, boss, rift, travel, victory', () => {
  const w = makeWorld({ classes: ['frog', 'hen', 'bat'] });
  const [a, b, c] = w.players;
  const seen = new Set<string>();
  const go = (seconds: number, until?: () => boolean): boolean => run(w, seconds, () => {
    for (const ev of w.takeEvents()) seen.add(ev.type);
    for (const p of [a, b]) p.hp = p.stats.maxHp;
    return until?.();
  });
  assert.equal(w.stage.phase, 'intro');
  go(3.1);
  assert.equal(w.stage.phase, 'hunt');
  for (let stage = 0; stage < 3; stage += 1) {
    assert.equal(w.stage.index, stage);
    go(3.1);
    if (stage === 0) {
      for (const s of w.stage.shards) {
        a.x = s.x;
        a.y = s.y;
        const drafts = (w.draftQueue.get(b.id)?.length ?? 0) + (w.drafts.has(b.id) ? 1 : 0);
        assert.ok(go(12, () => s.done), 'shard not absorbed');
        const after = (w.draftQueue.get(b.id)?.length ?? 0) + (w.drafts.has(b.id) ? 1 : 0);
        assert.ok(after > drafts, 'everyone gets a draft');
      }
    } else w.stage.timer = 0.01;
    go(0.1);
    assert.equal(w.stage.phase, 'boss');
    const boss = bossOf(w);
    assert.ok(boss);
    c.status = 'dead';
    a.hp = 50;
    damageEnemy(w, boss, 1e9, { source: a.id, via: 'primary' });
    if (stage === 2) break;
    assert.ok(go(4, () => w.stage.rift !== null), 'no rift');
    const rift = w.stage.rift;
    assert.ok(rift && !circleBlocked(w.level, rift.x, rift.y, 11));
    a.x = rift.x;
    a.y = rift.y;
    b.x = rift.x + 300;
    go(2);
    assert.equal(w.stage.index, stage, 'must wait for everyone alive');
    b.x = rift.x;
    b.y = rift.y;
    assert.ok(go(2, () => w.stage.index === stage + 1), 'did not travel');
    assert.equal(c.status, 'alive', 'the dead return');
    for (const p of w.players) assert.ok(Math.hypot(p.x - w.level.spawn.x, p.y - w.level.spawn.y) < 60);
  }
  assert.ok(go(6, () => w.outcome !== null));
  assert.equal(w.outcome, 'victory');
  assert.ok(a.totals.stardust > 100);
  for (const type of ['shard-start', 'shard-done', 'boss-spawn', 'boss-dead', 'rift-open']) assert.ok(seen.has(type), type);
});

test('defeat when nobody is left standing', () => {
  const w = makeWorld({ classes: ['frog', 'hen'] });
  // Apart, or the healthy one would simply revive the other.
  w.players[1].x += 200;
  w.players[0].status = 'downed';
  w.players[0].bleedout = 20;
  run(w, 3);
  assert.equal(w.outcome, null);
  w.players[1].status = 'downed';
  w.players[1].bleedout = 20;
  run(w, 2);
  assert.equal(w.outcome, 'defeat');
});

test('spawns are off-screen and reachable, and the opening is gentle', () => {
  for (const seed of [3, 11, 58]) {
    const w = makeWorld({ seed, quiet: false });
    const p = w.players[0];
    const known = new Set<number>();
    fatten(p);
    run(w, 90, () => {
      const field = new FlowField(w.level);
      const fresh = w.enemies.filter((e) => !known.has(e.id) && !e.mem.risen);
      if (fresh.length > 0) field.compute([p]);
      for (const e of fresh) {
        known.add(e.id);
        assert.ok(Math.abs(e.x - p.x) > 355 || Math.abs(e.y - p.y) > 200, `${e.kind} appeared on screen`);
        assert.ok(field.distance(e.x, e.y) < Infinity, `${e.kind} cannot reach anyone`);
      }
      if (w.time < 30) {
        assert.ok(w.enemies.length <= 9);
        assert.ok(w.enemies.every((e) => (e.kind === 'crow' || e.kind === 'fox') && !e.awakened));
      }
    });
    assert.ok(known.size > 15, 'too quiet');
  }
});

test('same seed and inputs give the same run', () => {
  const play = (): string => {
    const w = new World({ seed: 99, night: 2, solo: true, players: [{ id: 1, name: 'x', classId: 'hen', ranks: {} }] });
    playBots(w, 100);
    return JSON.stringify([w.tick, w.players[0].hp, w.players[0].xp, w.enemies.map((e) => [e.id, e.x, e.y, e.hp, e.action])]);
  };
  assert.equal(play(), play());
});

test('bots answer their drafts', () => {
  const solo = new World({ seed: 4, night: 1, solo: true, players: [{ id: 1, name: 'x', classId: 'bat', ranks: { headstart: 2 } }] });
  assert.ok(solo.paused);
  for (let i = 0; i < 20; i += 1) botDraft(solo, 1);
  assert.ok(!solo.paused);
  assert.ok(solo.players[0].buildOrder.length === 2);
});

/**
 * No run may stall. Four things could: a boss nobody can reach, a rift nobody can enter, a shard behind a wall, or a
 * bot walking into a corner. Reachability is checked for many maps, then bots play whole runs against a progress watchdog.
 */
test('every shard, arena and spawn is connected on 25 seeds', () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    for (const stage of STAGES) {
      const w = makeWorld({ seed: seed * 101, stage: stage.index });
      const field = new FlowField(w.level);
      field.compute([w.level.spawn]);
      for (const at of [...w.level.shards, w.level.bossArena]) {
        assert.ok(field.distance(at.x, at.y) < Infinity, `seed ${seed * 101} stage ${stage.index} has an unreachable goal`);
      }
    }
  }
});

test('no run stalls: bots always finish, and nothing enters a wall on the way', () => {
  // The seeds that stalled bots during development. Wider sweeps belong to `npm run simulate`, which lists TIMEOUTS.
  const runs: Array<[number, ClassId]> = [[1, 'frog'], [405, 'bat'], [102, 'hen']];
  for (const [seed, classId] of runs) {
    const w = new World({ seed, night: 1, solo: true, players: [{ id: 1, name: 'x', classId, ranks: {} }] });
    const p = w.players[0];
    let key = '';
    let since = 0;
    let bossHp = Infinity;
    playBots(w, 1500, () => {
      // Immortal, so every run visits all three stages whatever the balance is this week.
      p.hp = p.stats.maxHp;
      if (w.tick % 5 === 0) assertSane(w);
      w.takeEvents();
      const boss = bossOf(w);
      const progress = `${w.stage.index}${w.stage.phase}${w.stage.rift ? 'r' : ''}`;
      if (progress !== key || (boss && boss.hp < bossHp - 1)) {
        since = w.time;
        bossHp = boss?.hp ?? Infinity;
      }
      key = progress;
      const patience = w.stage.phase === 'hunt' ? 245 : 40;
      assert.ok(w.time - since < patience, `${classId}#${seed} stalled in ${progress} at ${w.time.toFixed(0)} s`);
    });
    assert.equal(w.outcome, 'victory', `${classId}#${seed}`);
  }
});

test('a boss finds a player who hides from it', () => {
  const w = makeWorld();
  const p = w.players[0];
  fatten(p);
  run(w, 3.2);
  w.stage.timer = 0.01;
  run(w, 0.1);
  const boss = bossOf(w);
  assert.ok(boss);
  // The player never moves from the spawn, a thousand units away.
  assert.ok(run(w, 30, () => Math.hypot(boss.x - p.x, boss.y - p.y) < HEART_RANGE && p.totals.taken > 0));
});

test('150 enemies and 4 players fit the tick budget', () => {
  const w = makeWorld({ stage: 2, night: 3, classes: ['hen', 'frog', 'bat', 'snake'] });
  const samples: number[] = [];
  for (let i = 0; i < 900; i += 1) {
    for (const p of w.players) {
      fatten(p);
      p.stats.damage = 0.2;
      w.setInput(p.id, botInput(w, p.id, BOT_SKILL.expert));
    }
    w.stage.timer = 200;
    w.mem.clock = 60;
    for (let k = 0; k < 20 && w.enemies.length < 148; k += 1) spawnGroup(w, 150 - w.enemies.length, false);
    const t = performance.now();
    w.step();
    if (i > 200) samples.push(performance.now() - t);
    w.takeEvents();
  }
  samples.sort((x, y) => x - y);
  // The median ignores whatever else this machine is doing; budgets are 2 ms average on a quiet one.
  assert.ok(samples[samples.length >> 1] < 2, `median ${samples[samples.length >> 1].toFixed(2)} ms`);
});
