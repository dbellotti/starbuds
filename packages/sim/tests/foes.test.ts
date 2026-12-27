import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AFFIX_IDS, ENEMIES } from '@starbuds/shared';

import { REGULARS, assertSane, fatten, makeWorld, run } from './foes.helpers.ts';
import { damageEnemy } from '../src/combat.ts';
import { FlowField } from '../src/enemies/nav.ts';
import { addBleed, slowEnemy, spawnEnemy, stunEnemy, tauntEnemy } from '../src/enemies.ts';
import type { Enemy } from '../src/types.ts';
import type { World } from '../src/world.ts';
import { spawnZone } from '../src/zones.ts';

function near(w: World, kind: Enemy['kind'], d: number, o = {}): Enemy {
  const p = w.players[0];
  const e = spawnEnemy(w, kind, p.x + d, p.y, o);
  assert.ok(e);
  return e;
}
const hit = (w: World, e: Enemy, amount: number, from = 0): number =>
  damageEnemy(w, e, amount, { source: from, via: 'primary', crit: false });

for (const kind of REGULARS) {
  for (const awakened of [false, true]) {
    test(`${awakened ? 'awakened ' : ''}${kind} hurts a passive player, warns first, and dies`, () => {
      const w = makeWorld();
      const p = w.players[0];
      fatten(p);
      const e = near(w, kind, 90, { awakened });
      let warned = -1;
      const landed = run(w, 25, () => {
        assertSane(w);
        if (warned < 0 && (e.action === 'windup' || w.zones.some((z) => z.hostile && z.kind.startsWith('warn')))) warned = w.time;
        return p.totals.taken > 0;
      });
      assert.ok(landed, 'never landed a hit in 25 s');
      if (kind !== 'crow') {
        assert.ok(warned >= 0, 'hit without a telegraph');
        // A skunk's trail is its own warning; everything else must give at least 0.35 s.
        if (kind !== 'skunk') assert.ok(w.time - warned >= 0.35, `only ${(w.time - warned).toFixed(2)} s of warning`);
      }
      if (e.dead) return; // the moth spends itself
      run(w, 6, () => e.action !== 'hidden');
      hit(w, e, 1e6);
      hit(w, e, 1e6);
      assert.ok(e.dead);
      if (kind === 'skunk' && awakened) assert.equal(w.enemies.filter((o) => o.kind === 'skunk' && !o.dead).length, 2);
    });
  }
}

test('flock shields hold until the leader dies', () => {
  const w = makeWorld();
  const flock = [0, 1, 2, 3].map((i) => near(w, 'crow', 200 + i * 20, { awakened: true }));
  assert.ok(flock.slice(1).every((c) => c.shield > 0));
  hit(w, flock[0], 1e6);
  assert.ok(flock.slice(1).every((c) => c.shield === 0 && !c.dead));
});

test('boar: awakened armour covers the front only, and walls stun it', () => {
  const w = makeWorld();
  const e = near(w, 'boar', 100, { awakened: true });
  e.aim = Math.PI;
  const front = damageEnemy(w, e, 10, { source: 0, via: 'primary', fromX: e.x - 50, fromY: e.y });
  const back = damageEnemy(w, e, 10, { source: 0, via: 'primary', fromX: e.x + 50, fromY: e.y });
  assert.ok(front < back * 0.5);

  const w2 = makeWorld();
  const field = new FlowField(w2.level);
  const { spawn } = w2.level;
  const charger = near(w2, 'boar', 0, {});
  let angle = 0;
  let best = Infinity;
  for (let a = 0; a < 6.28; a += 0.1) {
    const d = field.clearRun(spawn.x, spawn.y, a, 600, 10);
    if (d < best && d > 40) {
      best = d;
      angle = a;
    }
  }
  charger.x = spawn.x + Math.cos(angle) * Math.max(0, best - 200);
  charger.y = spawn.y + Math.sin(angle) * Math.max(0, best - 200);
  charger.aim = angle;
  charger.action = 'attack';
  charger.actionT = 0;
  fatten(w2.players[0]);
  assert.ok(run(w2, 2, () => charger.action === 'stunned'), 'hit no wall');
});

test('awakened owl raises the fallen; awakened raccoon steals and repays double', () => {
  const w = makeWorld();
  fatten(w.players[0]);
  near(w, 'owl', 150, { awakened: true });
  hit(w, near(w, 'fox', 120), 1e6);
  assert.ok(run(w, 12, () => w.enemies.some((e) => e.kind === 'fox' && e.mem.risen > 0)));

  const w2 = makeWorld();
  const thief = near(w2, 'raccoon', 170, { awakened: true });
  hit(w2, near(w2, 'crow', 200), 1e6);
  assert.ok(run(w2, 8, () => (thief.mem.loot ?? 0) > 0), 'stole nothing');
  const loot = thief.mem.loot;
  const before = w2.pickups.filter((q) => !q.dead).reduce((n, q) => n + (q.kind.startsWith('xp') ? q.value : 0), 0);
  hit(w2, thief, 1e6);
  const after = w2.pickups.filter((q) => !q.dead).reduce((n, q) => n + (q.kind.startsWith('xp') ? q.value : 0), 0);
  assert.ok(after - before >= loot * 2);
});

test('affixes', () => {
  assert.equal(AFFIX_IDS.length, 6);
  const spawn = (w: World, affix: (typeof AFFIX_IDS)[number]): Enemy => {
    fatten(w.players[0]);
    return near(w, 'fox', 110, { elite: true, affixes: [affix] });
  };
  let w = makeWorld();
  let e = spawn(w, 'warded');
  assert.ok(e.shield > 0);
  hit(w, e, e.shield + 1);
  assert.equal(e.shield, 0);
  run(w, 3.5);
  assert.equal(e.shield, 0);
  run(w, 2);
  assert.ok(e.shield > 0, 'ward did not regrow');

  w = makeWorld();
  e = spawn(w, 'splitting');
  hit(w, e, 1e6);
  assert.equal(w.enemies.filter((o) => !o.dead).length, 2);

  w = makeWorld();
  e = spawn(w, 'volatile');
  e.x = w.players[0].x + 20;
  hit(w, e, 1e6);
  assert.equal(w.players[0].totals.taken, 0);
  run(w, 1);
  assert.ok(w.players[0].totals.taken > 0, 'corpse did not explode');

  w = makeWorld();
  e = spawn(w, 'storm');
  assert.ok(run(w, 5, () => w.takeEvents().some((ev) => ev.type === 'fx' && ev.fx === 'thunder')));

  w = makeWorld();
  e = spawn(w, 'blink');
  assert.ok(run(w, 8, () => {
    hit(w, e, 0.5);
    return w.takeEvents().some((ev) => ev.type === 'fx' && ev.fx === 'blink');
  }));

  w = makeWorld();
  e = spawn(w, 'leech');
  e.hp = 10;
  assert.ok(run(w, 20, () => e.hp > 12), 'did not heal from damage dealt');
});

test('elites are awakened, bigger, and drop a chest', () => {
  const w = makeWorld();
  const e = near(w, 'fox', 120, { elite: true, affixes: ['warded'] });
  assert.ok(e.awakened && e.scale > 1.3 && e.maxHp > ENEMIES.fox.hp * 3);
  hit(w, e, 1e6);
  assert.ok(w.pickups.some((p) => p.kind === 'chest'));
});

test('stun, slow, bleed, taunt, knockback and decoys', () => {
  const w = makeWorld({ classes: ['frog', 'hen'] });
  const [a, b] = w.players;
  fatten(a);
  fatten(b);
  const e = near(w, 'fox', 100);
  run(w, 6, () => e.action === 'windup');
  stunEnemy(e, 1);
  run(w, 0.1);
  assert.equal(e.action, 'stunned');
  assert.ok(!w.zones.some((z) => z.kind === 'warn-line'), 'stun must cancel the telegraph');
  run(w, 1.1);
  assert.notEqual(e.action, 'stunned');

  slowEnemy(e, 0.5, 1);
  slowEnemy(e, 0.2, 5);
  assert.equal(e.slow, 0.5);
  run(w, 1.1);
  assert.equal(e.slow, 0);

  const hp = e.hp;
  addBleed(e, 4, 3, a.id);
  run(w, 3.6);
  assert.ok(Math.abs(hp - e.hp - 12) < 0.01, `bled ${hp - e.hp}, wanted 12`);
  assert.equal(e.bleeds.length, 0);

  const c = near(w, 'crow', 60);
  tauntEnemy(c, b.id, 5);
  run(w, 0.1);
  spawnZone(w, { kind: 'decoy', hostile: false, x: c.x + 150, y: c.y, life: 3, radius: 14 });
  const x = c.x;
  run(w, 0.5);
  assert.ok(c.x < x + 30, 'a taunt beats a decoy');
  const d = near(w, 'crow', 80);
  const taken = a.totals.taken + b.totals.taken;
  c.dead = true;
  e.dead = true;
  spawnZone(w, { kind: 'decoy', hostile: false, x: d.x + 90, y: d.y, life: 3, radius: 14 });
  run(w, 2);
  assert.equal(a.totals.taken + b.totals.taken, taken, 'the decoy should have drawn it off');

  const k = near(w, 'crow', 100);
  damageEnemy(w, k, 1, { source: 0, via: 'primary', knockback: 300, fromX: k.x - 10, fromY: k.y });
  const kx = k.x;
  run(w, 0.2);
  assert.ok(k.x > kx + 15);
});

test('crowds spread out instead of stacking', () => {
  const w = makeWorld();
  fatten(w.players[0]);
  for (let i = 0; i < 30; i += 1) near(w, 'fox', 150);
  run(w, 4);
  let stacked = 0;
  for (const a of w.enemies) for (const b of w.enemies) if (a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y) < 8) stacked += 1;
  assert.ok(stacked <= 3, `${stacked} pairs on top of each other`);
});
