import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLASS_IDS, CLASSES, MUTATIONS, MUTATION_IDS, SKILL_NODES, Tile, TILE_SIZE, emptyInput, xpForLevel } from '@starbuds/shared';

import { CENTER, arena, lost, near } from './heroes.helpers';
import { damageEnemy, damagePlayer } from '../src/combat';
import { queueDraft, takeCard } from '../src/drafts';
import { spawnEnemy } from '../src/enemies';
import { grantXp } from '../src/players';
import type { Player } from '../src/types';
import { World } from '../src/world';

const AIM = { ax: CENTER + 60, ay: CENTER };
const kill = (w: World, p: Player): number => damagePlayer(w, p, 9999, null, p.x, p.y);

/* ----- Classes ----- */

test('a level 1 hero kills a 38 HP fox in about a second', () => {
  for (const id of CLASS_IDS) {
    const a = arena(id);
    a.input(AIM);
    const e = a.dummy(60, 0, { hp: 38, maxHp: 38 });
    a.input({ primary: true });
    let t = 0;
    while (!e.dead && t < 90) {
      a.tick();
      t += 1;
    }
    assert.ok(t / 30 >= 0.3 && t / 30 <= 1.2, `${id} took ${(t / 30).toFixed(2)} s`);
  }
});

test('gravity egg drags enemies together, then bursts', () => {
  const a = arena('hen');
  a.input({ ax: CENTER + 150 });
  const e = a.dummy(150, 80);
  a.press('secondary');
  a.seconds(1.2);
  assert.ok(e.y - CENTER < 20);
  assert.equal(lost(e), 0);
  a.seconds(0.4);
  near(lost(e), CLASSES.hen.secondary.damage);
});

test('bullrush carries enemies and stuns them on a wall', () => {
  const a = arena('frog');
  a.input(AIM);
  const e = a.dummy(60, 0);
  const wall = Math.floor((CENTER + 170) / TILE_SIZE);
  for (let y = 0; y < a.w.level.height; y += 1) a.w.level.tiles[y * a.w.level.width + wall] = Tile.wall;
  a.press('secondary');
  a.seconds(0.5);
  near(lost(e), 45);
  assert.ok(e.x > CENTER + 110, `carried to ${e.x - CENTER}`);
  assert.ok(e.stunT > 1);
});

test('phase dive lands on the cursor, crits, and never ends inside a wall', () => {
  const a = arena('bat');
  a.input({ ax: CENTER + 150 });
  const e = a.dummy(150, 0);
  a.press('secondary');
  near(a.p.x, CENTER + 150);
  near(lost(e), 48 * 1.75);
  const b = arena('bat');
  const col = Math.floor((CENTER + 150) / TILE_SIZE);
  for (let y = 0; y < b.w.level.height; y += 1) b.w.level.tiles[y * b.w.level.width + col] = Tile.wall;
  b.input({ ax: CENTER + 150 });
  b.press('secondary');
  assert.ok(b.p.x < col * TILE_SIZE && b.p.x > CENTER + 80);
});

test('the dome stops shots and heals allies', () => {
  const a = arena('snake');
  a.p.hp = 50;
  a.press('secondary');
  a.shoot(150, 0, -200, 0);
  a.seconds(4);
  near(a.p.hp, 70);
  assert.equal(a.w.projectiles.length, 0);
});

test('ultimates need a full charge, deal their damage, and do not recharge themselves', () => {
  for (const id of CLASS_IDS) {
    const a = arena(id);
    a.input(AIM);
    const pack = [0, 1, 2, 3, 4, 5].map((i) => a.dummy(60 + i * 12, i % 2 ? 14 : -14));
    a.press('ultimate');
    a.seconds(0.2);
    assert.equal(pack.reduce((s, e) => s + lost(e), 0), 0, `${id} without charge`);
    a.p.ult = 1;
    a.press('ultimate');
    a.seconds(4.5);
    const total = pack.reduce((s, e) => s + lost(e), 0);
    assert.ok(total >= 600, `${id} dealt ${total}`);
    assert.equal(a.p.ult, 0);
  }
});

test('plague deals exactly its listed damage to one target', () => {
  const a = arena('frog');
  a.input(AIM);
  const e = a.dummy(100, 0);
  a.p.ult = 1;
  a.press('ultimate');
  a.seconds(3);
  near(lost(e), 160);
});

test('dash and ultimate fire on press, not while held', () => {
  const a = arena('bat');
  a.input({ dash: true });
  a.seconds(0.6);
  assert.equal(a.p.dashCharges, 1);
  a.p.ult = 1;
  a.input({ ultimate: true });
  a.tick();
  a.p.ult = 1;
  a.seconds(1);
  assert.equal(a.p.ult, 1);
});

/* ----- Death, revive ----- */

test('second wind: solo only, once, at half health with enemies pushed away', () => {
  const solo = arena('hen', { solo: true });
  const e = solo.dummy(40, 0);
  solo.tick();
  kill(solo.w, solo.p);
  assert.equal(solo.p.status, 'alive');
  near(solo.p.hp, CLASSES.hen.maxHp * 0.5);
  assert.ok(e.kx > 0 && solo.p.iframes > 0);
  assert.ok(solo.w.events.some((x) => x.type === 'revived'));
  solo.p.iframes = 0;
  kill(solo.w, solo.p);
  assert.equal(solo.p.status, 'downed');
  const coop = arena('hen', { mates: ['frog'] });
  kill(coop.w, coop.p);
  assert.equal(coop.p.status, 'downed');
  const bought = arena('hen', { mates: ['frog'], ranks: { wind: 1 } });
  kill(bought.w, bought.p);
  assert.equal(bought.p.status, 'alive');
});

test('a teammate revives in 2.5 s; leaving undoes progress; nobody means death after 25 s', () => {
  const a = arena('hen', { mates: ['frog'] });
  const mate = a.w.players[1];
  kill(a.w, a.p);
  mate.y = a.p.y + 30;
  a.seconds(2);
  near(a.p.revive, 0.8, 0.03);
  assert.equal(a.p.bleedout, 25, 'bleeding pauses while helped');
  mate.y += 300;
  a.seconds(1);
  near(a.p.revive, 0.4, 0.05);
  mate.y -= 300;
  a.seconds(1.6);
  assert.equal(a.p.status, 'alive');
  near(a.p.hp, CLASSES.hen.maxHp * 0.4);
  assert.equal(mate.totals.revives, 1);
  a.p.iframes = 0;
  mate.y += 300;
  kill(a.w, a.p);
  a.seconds(24.8);
  assert.equal(a.p.status, 'downed');
  a.seconds(0.4);
  assert.equal(a.p.status, 'dead');
  assert.ok(a.w.events.some((x) => x.type === 'died'));
});

/* ----- Drafts ----- */

function world(ranks: Record<string, number> = {}, solo = true, seed = 5): { w: World; p: Player } {
  const w = new World({ seed, night: 1, solo, players: [{ id: 1, name: 'a', classId: 'hen', ranks }] });
  return { w, p: w.players[0] };
}

test('even levels offer the next node of each branch, odd levels three distinct mutations', () => {
  const { w, p } = world();
  grantXp(w, p, xpForLevel(1));
  assert.equal(p.level, 2);
  assert.equal(w.paused, true);
  const first = w.drafts.get(1);
  assert.ok(first);
  assert.deepEqual(first.cards.map((c) => c.id), ['hen.storm.1', 'hen.brood.1', 'hen.foresight.1']);
  assert.equal(w.pickDraft(1, first.id + 1, 0), false, 'stale id');
  assert.equal(w.pickDraft(1, first.id, 3), false, 'no such card');
  assert.equal(w.pickDraft(2, first.id, 0), false, 'someone else');
  assert.equal(w.pickDraft(1, first.id, 0), true);
  assert.equal(w.paused, false);
  grantXp(w, p, xpForLevel(2));
  const second = w.drafts.get(1);
  assert.ok(second);
  assert.equal(second.kind, 'mutation');
  assert.equal(new Set(second.cards.map((c) => c.id)).size, 3);
  assert.ok(second.cards.every((c) => c.id in MUTATIONS && c.rarity === MUTATIONS[c.id].rarity));
});

test('several drafts queue and each is rolled against the build at that moment', () => {
  const { w, p } = world();
  queueDraft(w, p, 'skill');
  queueDraft(w, p, 'skill');
  queueDraft(w, p, 'mutation');
  const ids: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const d = w.drafts.get(1);
    assert.ok(d);
    ids.push(d.cards[0].id);
    w.pickDraft(1, d.id, 0);
  }
  assert.deepEqual(ids.slice(0, 2), ['hen.storm.1', 'hen.storm.2']);
  assert.ok(ids[2] in MUTATIONS);
  assert.equal(w.drafts.size, 0);
  assert.deepEqual(p.buildOrder, ids);
});

test('finished branches are skipped and topped up; maxed mutations never appear', () => {
  const { w, p } = world();
  for (let t = 1; t <= 5; t += 1) takeCard(w, p, `hen.storm.${t}`);
  for (let t = 1; t <= 4; t += 1) takeCard(w, p, `hen.brood.${t}`);
  queueDraft(w, p, 'skill');
  const d = w.drafts.get(1);
  assert.ok(d);
  assert.deepEqual(d.cards.map((c) => c.rarity).slice(0, 2), ['capstone', 'skill']);
  assert.equal(d.cards[2].kind, 'mutation');
  w.drafts.clear();
  const open = ['twitch', 'echo'];
  for (const id of MUTATION_IDS) if (!open.includes(id)) p.build.set(id, MUTATIONS[id].maxStacks);
  queueDraft(w, p, 'mutation');
  assert.deepEqual(w.drafts.get(1)?.cards.map((c) => c.id).sort(), ['echo', 'twitch']);
});

test('rarity follows its weights and luck shifts them', () => {
  const share = (luck: number): Record<string, number> => {
    const { w, p } = world();
    p.stats.luck = luck;
    const seen = { common: 0, rare: 0, epic: 0 } as Record<string, number>;
    for (let i = 0; i < 1500; i += 1) {
      queueDraft(w, p, 'mutation');
      for (const c of w.drafts.get(1)?.cards ?? []) seen[c.rarity] += 1 / 4500;
      w.drafts.clear();
    }
    return seen;
  };
  const plain = share(1);
  const lucky = share(2);
  assert.ok(plain.common > 0.55 && plain.rare > 0.2 && plain.epic > 0.04 && plain.epic < 0.12, JSON.stringify(plain));
  assert.ok(lucky.epic > plain.epic * 1.3 && lucky.common < plain.common);
});

test('rerolls replace mutations, cost one, and are not offered for a hand of nodes', () => {
  const { w, p } = world({ reroll: 1 });
  queueDraft(w, p, 'skill');
  const nodes = w.drafts.get(1);
  assert.ok(nodes);
  assert.equal(nodes.rerolls, 0);
  assert.equal(w.rerollDraft(1, nodes.id), false);
  w.pickDraft(1, nodes.id, 0);
  queueDraft(w, p, 'mutation');
  const before = w.drafts.get(1);
  assert.ok(before);
  assert.equal(before.rerolls, 1);
  assert.equal(w.rerollDraft(1, before.id), true);
  const after = w.drafts.get(1);
  assert.ok(after);
  assert.ok(after.cards.every((c) => !before.cards.some((b) => b.id === c.id)));
  assert.equal(w.pickDraft(1, before.id, 0), false);
  assert.equal(w.rerollDraft(1, after.id), false);
});

test('head start grants levels with their drafts, and Silo mods apply', () => {
  const { w, p } = world({ headstart: 2, grain: 2, spite: 1 });
  assert.equal(p.level, 3);
  assert.equal(w.drafts.get(1)?.kind, 'skill');
  assert.deepEqual(w.draftQueue.get(1), ['mutation']);
  assert.ok(p.stats.maxHp >= CLASSES.hen.maxHp + 16);
  assert.ok(p.stats.damage > 1.04);
});

/* ----- Guard rails ----- */

test('procs never proc', () => {
  const a = arena('bat', { cards: ['chain-mind', 'chain-mind', 'frost-breath', 'bat.fortune.1', 'bat.fortune.2', 'bat.fortune.3'] });
  const e = a.dummy(60, 0);
  a.dummy(60, 40);
  a.tick();
  for (const via of ['proc', 'dot'] as const) {
    a.w.events = [];
    for (let i = 0; i < 200; i += 1) damageEnemy(a.w, e, 10, { source: 1, via, crit: via === 'proc' });
    assert.equal(a.w.events.filter((x) => x.type === 'hit').length, 200);
    assert.equal(e.slowT, 0);
  }
});

test('four absurd builds against 150 enemies keep up with the tick rate', () => {
  const w = new World({
    seed: 4, night: 1, solo: false,
    players: CLASS_IDS.map((classId, i) => ({ id: i + 1, name: classId, classId, ranks: {} }))
  });
  for (const p of w.players) {
    for (const id of Object.keys(SKILL_NODES)) if (id.startsWith(p.classId)) takeCard(w, p, id);
    for (const id of MUTATION_IDS) for (let i = 0; i < MUTATIONS[id].maxStacks; i += 1) takeCard(w, p, id);
  }
  let spent = 0;
  const ticks = 450;
  for (let t = 0; t < ticks; t += 1) {
    for (const p of w.players) {
      const a = t / 25 + p.id;
      p.iframes = 1;
      w.setInput(p.id, {
        ...emptyInput(), seq: t, ax: p.x + Math.cos(a) * 90, ay: p.y + Math.sin(a) * 90, primary: true,
        secondary: true, dash: t % 30 < 2, ultimate: t % 10 === 0
      });
    }
    for (let i = 0; i < 40 && w.enemies.length < 150; i += 1) {
      const p = w.players[i % 4];
      const a = w.rng.range(0, Math.PI * 2);
      spawnEnemy(w, 'fox', p.x + Math.cos(a) * 120, p.y + Math.sin(a) * 120, { hpScale: t % 3 ? 1 : 20 });
    }
    const start = performance.now();
    w.step();
    spent += performance.now() - start;
    w.takeEvents();
    w.drafts.clear();
    w.outcome = null;
  }
  const mean = spent / ticks;
  // The budget is 4 ms on an idle machine (`npm run simulate` reports it). CI runners are shared, so this
  // only catches blow-ups that would make the server fall behind.
  assert.ok(mean < 14, `mean ${mean.toFixed(2)} ms`);
});

test('same seed and inputs give identical snapshots', () => {
  const run = (): string => {
    const w = new World({
      seed: 99, night: 2, solo: false,
      players: CLASS_IDS.map((classId, i) => ({ id: i + 1, name: classId, classId, ranks: {} }))
    });
    for (const p of w.players) {
      for (const id of Object.keys(SKILL_NODES)) if (id.startsWith(p.classId)) takeCard(w, p, id);
      for (const id of MUTATION_IDS) takeCard(w, p, id);
    }
    let out = '';
    for (let t = 0; t < 900; t += 1) {
      for (const p of w.players) {
        const a = t / 20 + p.id;
        w.setInput(p.id, {
          ...emptyInput(), seq: t, mx: Math.cos(a / 3), my: Math.sin(a / 2), ax: p.x + Math.cos(a) * 120,
          ay: p.y + Math.sin(a) * 120, primary: true, secondary: true, dash: t % 40 < 3, ultimate: t % 30 === 0
        });
      }
      w.step();
      if (t % 30 === 0) out += JSON.stringify(w.snapshot(w.takeEvents()));
    }
    return out;
  };
  const first = run();
  assert.ok(first.length > 10000);
  assert.ok(first === run());
});

test('a Bullrush cut short by travelling to the next stage does not lock the frog', () => {
  const w = new World({ seed: 3, night: 1, solo: true, players: [{ id: 1, name: 'B', classId: 'frog', ranks: {} }] });
  const input = (secondary: boolean, primary: boolean, seq: number) =>
    w.setInput(1, { seq, mx: 0, my: 0, ax: 9999, ay: w.players[0].y, primary, secondary, dash: false, ultimate: false });
  input(true, false, 1);
  w.step();
  w.step();
  assert.ok(w.players[0].mem.rush);
  w.loadStage(1);
  w.takeEvents();
  for (let i = 0; i < 60; i += 1) {
    input(false, true, i + 3);
    w.step();
  }
  assert.ok(w.takeEvents().some((e) => e.type === 'cast' && e.ability === 'primary'));
});
