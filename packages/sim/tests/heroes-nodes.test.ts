import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLASSES, SKILL_NODES } from '@starbuds/shared';
import type { ClassId } from '@starbuds/shared';

import { CENTER, arena, lost, near } from './heroes.helpers';
import type { Arena, ArenaOptions } from './heroes.helpers';
import { damageEnemy, damagePlayer } from '../src/combat';
import { healPlayer, onPlayerKill } from '../src/players';
import type { Enemy } from '../src/types';

const AIM = { ax: CENTER + 60, ay: CENTER };
const via = 'primary' as const;

/** Node plus everything below it in its branch, as a real player would have. */
function upTo(id: string): string[] {
  const [cls, branch, tier] = id.split('.');
  return Array.from({ length: Number(tier) }, (_, i) => `${cls}.${branch}.${i + 1}`);
}
function withNode(id: string, o: ArenaOptions = {}): Arena {
  const a = arena(id.split('.')[0] as ClassId, { ...o, cards: [...upTo(id), ...(o.cards ?? [])] });
  a.input(AIM);
  return a;
}
function without(id: string, o: ArenaOptions = {}): Arena {
  const a = arena(id.split('.')[0] as ClassId, { ...o, cards: [...upTo(id).slice(0, -1), ...(o.cards ?? [])] });
  a.input(AIM);
  return a;
}
/** One basic attack at close range, then time for it to land. */
function attackOnce(a: Arena, wait = 0.8): void {
  a.press('primary');
  a.seconds(wait);
}
const EGG = CLASSES.hen.secondary.damage;
const SWING = CLASSES.frog.primary.damage;
const SLAM = CLASSES.snake.primary.damage;
const HEAVY = SLAM * 1.1;
const bolt = (a: Arena): number => CLASSES.hen.primary.damage * a.p.stats.damage;
const stat = (id: string, pick: (a: Arena) => number): [number, number] => [pick(without(id)), pick(withNode(id))];

const CASES: Record<string, () => void> = {
  'hen.storm.1': () => {
    const a = withNode('hen.storm.1');
    a.dummy(80, 0);
    const other = a.dummy(80, 80);
    const third = a.dummy(80, 160);
    attackOnce(a);
    near(lost(other), bolt(a) * 0.6);
    assert.equal(lost(third), 0);
  },
  'hen.storm.2': () => {
    const [b, n] = stat('hen.storm.2', (a) => a.p.stats.damage);
    near(n / b, 1.15);
    const a = withNode('hen.storm.2');
    a.dummy(80, 0);
    const chain = [a.dummy(80, 80), a.dummy(80, 160), a.dummy(80, 240)];
    attackOnce(a);
    assert.deepEqual(chain.map((e) => lost(e) > 0), [true, true, false]);
  },
  'hen.storm.3': () => {
    const a = withNode('hen.storm.3');
    const e = a.dummy(80, 0);
    for (let i = 0; i < 7; i += 1) attackOnce(a);
    near(lost(e), bolt(a) * 7);
    const beside = a.dummy(80, 35);
    const before = lost(e);
    attackOnce(a);
    near(lost(e) - before, bolt(a) * 3);
    assert.ok(lost(beside) >= bolt(a) * 3 * 0.99, 'blast reaches the neighbour');
  },
  'hen.storm.4': () => {
    const total = (a: Arena): number => {
      const e = a.dummy(60, 0);
      a.press('secondary');
      a.seconds(2);
      return lost(e);
    };
    const b = total(without('hen.storm.4'));
    const n = total(withNode('hen.storm.4'));
    near(b, EGG * 1.15);
    near(n, b * 1.8, 0.02, 'four shocks of 20%');
  },
  'hen.storm.5': () => {
    const a = withNode('hen.storm.5');
    const e = a.dummy(0, 100);
    a.seconds(10);
    near(lost(e), bolt(a) * 30, 0.05);
    assert.equal(a.w.zones.filter((z) => z.kind === 'storm').length, 1);
  },
  'hen.brood.1': () => {
    const a = withNode('hen.brood.1');
    const e = a.dummy(100, 0);
    a.seconds(7);
    assert.equal(a.w.orbitals.filter((o) => o.kind === 'chick').length, 1);
    const pecks = lost(e) / (bolt(a) * 0.8);
    near(pecks, Math.round(pecks));
    assert.ok(pecks >= 8 && pecks <= 11, `pecks ${pecks}`);
  },
  'hen.brood.2': () => {
    const [b, n] = stat('hen.brood.2', (a) => a.p.stats.maxHp);
    assert.equal(n - b, 25);
    const a = withNode('hen.brood.2');
    a.tick();
    assert.equal(a.w.orbitals.length, 2);
  },
  'hen.brood.3': () => {
    const hits = (a: Arena, shots: number): number => {
      a.tick();
      for (let i = 0; i < shots; i += 1) {
        a.shoot(0, 90, 0, -200, 5);
        a.seconds(0.7);
      }
      return a.w.events.filter((e) => e.type === 'hurt').length;
    };
    assert.equal(hits(without('hen.brood.3'), 3), 3);
    assert.equal(hits(withNode('hen.brood.3'), 3), 1, 'two chicks block two of three');
    const a = withNode('hen.brood.3');
    assert.equal(hits(a, 2), 0);
    a.seconds(6);
    assert.equal(hits(a, 2), 0, 'ready again after 6 s');
  },
  'hen.brood.4': () => {
    const a = withNode('hen.brood.4');
    a.dummy(60, 0, { boss: true });
    a.press('secondary');
    let eggs = 0;
    let damage = 0;
    for (let i = 0; i < 60; i += 1) {
      a.tick();
      const homing = a.w.projectiles.filter((s) => s.kind === 'homing-egg');
      eggs = Math.max(eggs, homing.length);
      if (homing[0]) damage = homing[0].damage;
    }
    assert.equal(eggs, 5);
    near(damage, EGG * 0.35);
  },
  'hen.brood.5': () => {
    const a = withNode('hen.brood.5', { cards: [...upTo('hen.storm.3'), 'needle-mind'] });
    a.dummy(120, 0);
    const kinds = new Set<string>();
    let pierce = 0;
    let crit: boolean | undefined = false;
    for (let i = 0; i < 200; i += 1) {
      a.tick();
      for (const s of a.w.projectiles) {
        kinds.add(s.kind);
        pierce = Math.max(pierce, s.pierce);
        crit = s.crit;
      }
    }
    assert.equal(a.w.orbitals.length, 4);
    assert.ok(kinds.has('chick-bolt') && kinds.has('thunderbolt'));
    assert.ok(pierce >= 1);
    assert.equal(crit, undefined, 'crits roll normally');
    const plain = withNode('hen.brood.4', { cards: ['needle-mind'] });
    plain.dummy(120, 0);
    plain.seconds(0.3);
    assert.ok(plain.w.projectiles.every((s) => s.crit === false && s.pierce === 0));
  },
  'hen.foresight.1': () => {
    const crit = (cards: string[]): number => arena('hen', { cards, crits: true }).p.stats.critChance;
    near(crit(['hen.foresight.1']) - crit([]), 0.1);
  },
  'hen.foresight.2': () => {
    const [b, n] = stat('hen.foresight.2', (a) => a.p.stats.attackSpeed);
    near(n - b, 0.2);
    const reach = (a: Arena): boolean[] => {
      const line = [a.dummy(50, 0), a.dummy(90, 0), a.dummy(130, 0)];
      attackOnce(a);
      return line.map((e) => lost(e) > 0);
    };
    assert.deepEqual(reach(without('hen.foresight.2')), [true, false, false]);
    assert.deepEqual(reach(withNode('hen.foresight.2')), [true, true, false]);
  },
  'hen.foresight.3': () => {
    const slowed = (a: Arena): Enemy => {
      const e = a.dummy(0, 60);
      a.input({ mx: 1 });
      a.press('dash');
      damagePlayer(a.w, a.p, 10, null, 0, 0);
      return e;
    };
    const e = slowed(withNode('hen.foresight.3'));
    near(e.slow, 0.6);
    near(e.slowT, 2);
    assert.equal(slowed(without('hen.foresight.3')).slowT, 0);
    const still = withNode('hen.foresight.3');
    const bystander = still.dummy(0, 60);
    damagePlayer(still.w, still.p, 1, null, 0, 0);
    assert.equal(bystander.slowT, 0, 'being hit is not a dodge');
  },
  'hen.foresight.4': () => {
    const a = withNode('hen.foresight.4');
    const e = a.dummy(80, 0);
    a.p.secondaryCd = 5;
    damageEnemy(a.w, e, 10, { source: 1, via, crit: true });
    near(a.p.secondaryCd, 4.6);
    damageEnemy(a.w, e, 10, { source: 1, via, crit: false });
    near(a.p.secondaryCd, 4.6);
  },
  'hen.foresight.5': () => {
    const [b, n] = stat('hen.foresight.5', (a) => a.p.stats.critDamage);
    near(n - b, 0.5);
    const a = withNode('hen.foresight.5');
    const e = a.dummy(80, 0);
    attackOnce(a);
    near(lost(e), bolt(a) * 2.25);
    attackOnce(a);
    near(lost(e), bolt(a) * 3.25, 0.02, 'only the first');
  },

  'frog.quake.1': () => {
    const swings = (a: Arena, n: number): number => {
      const far = a.dummy(140, 0);
      for (let i = 0; i < n; i += 1) attackOnce(a, 0.5);
      return lost(far);
    };
    assert.equal(swings(without('frog.quake.1'), 3), 0);
    assert.equal(swings(withNode('frog.quake.1'), 2), 0);
    near(swings(withNode('frog.quake.1'), 3), SWING * 2 * 0.6);
  },
  'frog.quake.2': () => {
    near(stat('frog.quake.2', (a) => a.p.stats.area)[1], 1.2);
    near(stat('frog.quake.2', (a) => a.p.stats.knockback)[1], 1.2);
    const swing = (a: Arena): number => {
      const e = a.dummy(94, 0);
      attackOnce(a);
      return lost(e);
    };
    assert.equal(swing(without('frog.quake.2')), 0);
    assert.ok(swing(withNode('frog.quake.2')) > 0);
  },
  'frog.quake.3': () => {
    const a = withNode('frog.quake.3');
    a.press('secondary');
    a.seconds(0.5);
    const cracks = a.w.zones.filter((z) => z.kind === 'cracked');
    assert.ok(cracks.length >= 4);
    const e = a.dummy(0, 0, { x: cracks[2].x, y: cracks[2].y });
    a.seconds(1);
    near(lost(e), 45 * 0.3 * 2, 0.51, 'overlaps never double up');
    a.seconds(4);
    assert.equal(a.w.zones.length, 0);
    const total = lost(e);
    assert.ok(total <= 45 * 0.3 * 6 + 1 && total >= 45 * 0.3 * 5 - 1, `total ${total}`);
  },
  'frog.quake.4': () => {
    const a = withNode('frog.quake.4');
    const e = a.dummy(50, 0);
    attackOnce(a, 0.4);
    attackOnce(a, 0.4);
    assert.equal(e.stunT, 0);
    a.press('primary');
    near(e.stunT, 0.6);
  },
  'frog.quake.5': () => {
    const a = withNode('frog.quake.5');
    const e = a.dummy(50, 0);
    a.press('primary');
    near(lost(e), SWING * 2 * 1.6, 0.02, 'first swing slams and quakes');
  },
  'frog.frenzy.1': () => {
    const rate = (a: Arena): number => {
      const e = a.dummy(50, 0);
      a.input({ primary: true });
      a.seconds(8);
      return lost(e);
    };
    const gain = rate(withNode('frog.frenzy.1')) / rate(without('frog.frenzy.1'));
    assert.ok(gain > 1.32 && gain < 1.52, `gain ${gain}`);
    const a = withNode('frog.frenzy.1');
    a.dummy(50, 0);
    attackOnce(a, 0.1);
    assert.equal(a.p.mem.temper, 1);
    a.seconds(3);
    assert.equal(a.p.mem.temper, 0);
  },
  'frog.frenzy.2': () => {
    const hit = (hurt: boolean): number => {
      const a = withNode('frog.frenzy.2');
      const e = a.dummy(50, 0);
      if (hurt) a.p.hp = a.p.stats.maxHp * 0.4;
      a.press('primary');
      return lost(e);
    };
    near(hit(false), SWING * 1.08);
    near(hit(true), SWING * 1.08 * 1.2);
  },
  'frog.frenzy.3': () => {
    const a = withNode('frog.frenzy.3');
    a.p.hp = 50;
    a.dummy(50, 0, { hp: 1, maxHp: 1 });
    a.press('primary');
    near(a.p.hp, 52);
  },
  'frog.frenzy.4': () => {
    const cd = (a: Arena, hp: number): number => {
      a.dummy(80, 0, { hp, maxHp: hp });
      a.press('secondary');
      a.seconds(0.5);
      return a.p.secondaryCd;
    };
    assert.equal(cd(withNode('frog.frenzy.4'), 10), 0);
    assert.ok(cd(withNode('frog.frenzy.4'), 1e5) > 4);
    assert.ok(cd(without('frog.frenzy.4'), 10) > 4);
  },
  'frog.frenzy.5': () => {
    const a = withNode('frog.frenzy.5');
    a.p.mem.temper = 10;
    a.p.mem.temperT = 3;
    const e = a.dummy(50, 0);
    const edge = a.dummy(100, 0);
    a.press('primary');
    near(lost(e), SWING * 1.08 * 1.5);
    assert.ok(lost(edge) > 0, '+40% reach');
    const hp = a.p.hp;
    damagePlayer(a.w, a.p, 20, null, 0, 0);
    near(hp - a.p.hp, 14);
  },
  'frog.ironhide.1': () => {
    const [b, n] = stat('frog.ironhide.1', (a) => a.p.stats.maxHp);
    assert.equal(n - b, 25);
    const a = withNode('frog.ironhide.1');
    const hp = a.p.hp;
    damagePlayer(a.w, a.p, 50, null, 0, 0);
    near(hp - a.p.hp, 47);
  },
  'frog.ironhide.2': () => {
    const a = withNode('frog.ironhide.2');
    const e = a.dummy(50, 0);
    damagePlayer(a.w, a.p, 15, e, e.x, e.y);
    near(lost(e), 60);
  },
  'frog.ironhide.3': () => {
    const a = withNode('frog.ironhide.3');
    a.press('secondary');
    a.seconds(0.5);
    assert.equal(a.p.shield, 0, 'no hit, no shield');
    a.p.secondaryCd = 0;
    a.input({ ax: a.p.x + 60 });
    a.dummy(60, 0);
    a.press('secondary');
    a.seconds(0.4);
    near(a.p.shield, a.p.stats.maxHp * 0.18);
    a.seconds(5);
    assert.equal(a.p.shield, 0);
  },
  'frog.ironhide.4': () => {
    near(stat('frog.ironhide.4', (a) => a.p.stats.armor)[1], 0.14);
    const a = withNode('frog.ironhide.4');
    const e = a.dummy(0, 120);
    attackOnce(a, 0.5);
    attackOnce(a, 0.5);
    assert.equal(e.tauntedBy, 0);
    attackOnce(a, 0.1);
    assert.equal(e.tauntedBy, 1);
    assert.ok(e.tauntT > 0);
  },
  'frog.ironhide.5': () => {
    const a = withNode('frog.ironhide.5');
    const e = a.dummy(80, 0);
    a.tick();
    damagePlayer(a.w, a.p, 9999, null, 0, 0);
    assert.equal(a.p.status, 'alive');
    assert.equal(a.p.hp, 1);
    near(lost(e), SWING * 3);
    a.p.iframes = 0;
    a.p.hp = 100;
    damagePlayer(a.w, a.p, 9999, null, 0, 0);
    assert.equal(a.p.status, 'downed', 'not twice within 45 s');
    const b = withNode('frog.ironhide.5');
    damagePlayer(b.w, b.p, 9999, null, 0, 0);
    b.seconds(45.1);
    damagePlayer(b.w, b.p, 9999, null, 0, 0);
    assert.equal(b.p.status, 'alive');
  },

  'bat.shadow.1': () => {
    const a = withNode('bat.shadow.1');
    a.press('dash');
    const decoy = a.w.zones.find((z) => z.kind === 'decoy');
    assert.ok(decoy && !decoy.hostile);
    near(decoy.x, CENTER);
    a.seconds(1.8);
    assert.equal(a.w.zones.length, 1);
    a.seconds(0.3);
    assert.equal(a.w.zones.length, 0);
  },
  'bat.shadow.2': () => {
    const [b, n] = stat('bat.shadow.2', (a) => a.p.stats.moveSpeed);
    near(n / b, 1.1);
    const recharge = (a: Arena): number => {
      a.press('dash');
      let ticks = 0;
      while (a.p.dashCharges < 2) {
        a.tick();
        ticks += 1;
      }
      return ticks / 30;
    };
    near(recharge(without('bat.shadow.2')) / recharge(withNode('bat.shadow.2')), 1.2, 0.05);
  },
  'bat.shadow.3': () => {
    const boom = (a: Arena): number => {
      const e = a.dummy(0, 40);
      a.press('dash');
      a.seconds(2.2);
      return lost(e);
    };
    assert.equal(boom(without('bat.shadow.3')), 0);
    near(boom(withNode('bat.shadow.3')), 90);
  },
  'bat.shadow.4': () => {
    const cd = (a: Arena, hp: number): number => {
      a.dummy(60, 0, { hp, maxHp: hp });
      a.press('secondary');
      return a.p.secondaryCd;
    };
    assert.ok(cd(withNode('bat.shadow.4'), 10) <= 0.15);
    assert.ok(cd(withNode('bat.shadow.4'), 1e5) > 4);
    assert.ok(cd(without('bat.shadow.4'), 10) > 4);
  },
  'bat.shadow.5': () => {
    const a = withNode('bat.shadow.5');
    a.press('dash');
    a.seconds(0.6);
    const hp = a.p.hp;
    damagePlayer(a.w, a.p, 10, null, 0, 0);
    assert.equal(a.p.hp, hp);
    const e = a.dummy(0, 0, { x: a.p.x + 40, y: a.p.y });
    a.input({ ax: a.p.x + 200, ay: a.p.y });
    attackOnce(a);
    const first = lost(e);
    attackOnce(a);
    near(first, (lost(e) - first) * 3);
    a.seconds(0.2);
    damagePlayer(a.w, a.p, 10, null, 0, 0);
    assert.ok(a.p.hp < hp);
  },
  'bat.rend.1': () => {
    const total = (a: Arena): number => {
      const e = a.dummy(40, 0, { stunT: 99 });
      attackOnce(a, 0.4);
      a.seconds(4);
      return lost(e);
    };
    const b = total(without('bat.rend.1', { ai: true }));
    near(total(withNode('bat.rend.1', { ai: true })), b * 2.5, 0.08);
    const a = withNode('bat.rend.1');
    const e = a.dummy(40, 0);
    a.input({ primary: true });
    a.seconds(2);
    assert.equal(e.bleeds.length, 5);
  },
  'bat.rend.2': () => {
    const [b, n] = stat('bat.rend.2', (a) => a.p.stats.attackSpeed);
    near(n - b, 0.08);
    const a = withNode('bat.rend.2');
    a.press('primary');
    assert.equal(a.w.projectiles.filter((s) => s.kind === 'knife').length, 4);
  },
  'bat.rend.3': () => {
    const hit = (a: Arena, bleeds: number): number => {
      const e = a.dummy(200, 0);
      for (let i = 0; i < bleeds; i += 1) e.bleeds.push({ dps: 1, t: 3, owner: 1 });
      damageEnemy(a.w, e, 100, { source: 2, via, crit: false });
      return lost(e);
    };
    const mates: ClassId[] = ['frog'];
    near(hit(withNode('bat.rend.3', { mates }), 5), 125);
    near(hit(withNode('bat.rend.3', { mates }), 4), 100);
    near(hit(without('bat.rend.3', { mates }), 5), 100);
  },
  'bat.rend.4': () => {
    const dive = (a: Arena): Enemy => {
      const e = a.dummy(60, 0);
      for (let i = 0; i < 4; i += 1) e.bleeds.push({ dps: 10, t: 2, owner: 1 });
      a.press('secondary');
      return e;
    };
    const slash = 48 * 1.75;
    near(lost(dive(without('bat.rend.4'))), slash);
    const e = dive(withNode('bat.rend.4'));
    near(lost(e), slash + 160);
    assert.equal(e.bleeds.length, 0);
  },
  'bat.rend.5': () => {
    const a = withNode('bat.rend.5');
    const e = a.dummy(60, 0, { hp: 1, maxHp: 1 });
    e.bleeds.push({ dps: 1, t: 1, owner: 1 });
    const mate = a.dummy(60, 60);
    const far = a.dummy(60, 400);
    a.tick();
    damageEnemy(a.w, e, 5, { source: 1, via });
    assert.equal(mate.bleeds.length, 3);
    assert.equal(far.bleeds.length, 0);
  },
  'bat.fortune.1': () => {
    const a = arena('bat', { crits: true, cards: ['bat.fortune.1'] });
    near(a.p.stats.critChance, 0.19);
    near(a.p.stats.luck, 1.2);
  },
  'bat.fortune.2': () => {
    const a = withNode('bat.fortune.2');
    const e = a.dummy(300, 0);
    for (let i = 0; i < 1000; i += 1) damageEnemy(a.w, e, 1, { source: 1, via, crit: true });
    near(a.w.pickups.filter((x) => x.kind === 'xp').length, 200, 0.3);
  },
  'bat.fortune.3': () => {
    const a = withNode('bat.fortune.3');
    const e = a.dummy(300, 0);
    for (let i = 0; i < 2000; i += 1) damageEnemy(a.w, e, 10, { source: 1, via, crit: true });
    near(lost(e), 2000 * 17.5 * 1.125, 0.03);
  },
  'bat.fortune.4': () => {
    const a = withNode('bat.fortune.4');
    damagePlayer(a.w, a.p, 9999, null, 0, 0);
    assert.equal(a.p.status, 'alive');
    near(a.p.hp, a.p.stats.maxHp * 0.4);
    a.p.iframes = 0;
    a.w.levelVersion += 1;
    damagePlayer(a.w, a.p, 9999, null, 0, 0);
    assert.equal(a.p.status, 'alive', 'recharged by a new stage');
    a.p.iframes = 0;
    damagePlayer(a.w, a.p, 9999, null, 0, 0);
    assert.equal(a.p.status, 'downed');
  },
  'bat.fortune.5': () => {
    const a = withNode('bat.fortune.5');
    // Loaded Dice would blur the count.
    a.p.build.delete('bat.fortune.3');
    const e = a.dummy(300, 0);
    for (let i = 0; i < 6; i += 1) damageEnemy(a.w, e, 10, { source: 1, via, crit: true });
    near(lost(e), 105);
    damageEnemy(a.w, e, 10, { source: 1, via, crit: true });
    near(lost(e), 105 + 77.7);
  },

  'snake.gravity.1': () => {
    const drift = (a: Arena): number => {
      const e = a.dummy(60, 70, { hp: 1e6 });
      attackOnce(a, 0.5);
      return CENTER + 70 - e.y;
    };
    assert.equal(drift(without('snake.gravity.1')), 0);
    assert.ok(drift(withNode('snake.gravity.1')) > 20);
  },
  'snake.gravity.2': () => {
    near(stat('snake.gravity.2', (a) => a.p.stats.area)[1], 1.2);
    near(stat('snake.gravity.2', (a) => a.p.stats.damage)[1], 1.1);
  },
  'snake.gravity.3': () => {
    const a = withNode('snake.gravity.3');
    const e = a.dummy(0, 56);
    a.seconds(2 * Math.PI / 2.9);
    assert.equal(a.w.orbitals.filter((o) => o.kind === 'boulder').length, 2);
    near(lost(e), HEAVY * 0.6 * 2, 0.51);
    assert.ok(lost(e) > 0);
  },
  'snake.gravity.4': () => {
    const a = withNode('snake.gravity.4');
    // No pull and no boulders, so only the slam counts.
    a.p.build.delete('snake.gravity.1');
    a.p.build.delete('snake.gravity.3');
    const mid = a.dummy(60, 0);
    const rim = a.dummy(60, 66);
    attackOnce(a);
    near(lost(mid), HEAVY * 1.6);
    near(lost(rim), HEAVY);
  },
  'snake.gravity.5': () => {
    const a = withNode('snake.gravity.5');
    a.input({ ax: CENTER + 150 });
    const e = a.dummy(150, 80);
    for (let i = 0; i < 4; i += 1) attackOnce(a);
    assert.ok(!a.w.zones.some((z) => z.kind === 'black-hole'));
    attackOnce(a);
    const hole = a.w.zones.find((z) => z.kind === 'black-hole');
    assert.ok(hole);
    near(hole.life, 2);
    const before = lost(e);
    a.seconds(2);
    near(lost(e) - before, HEAVY * 1.5);
    assert.ok(Math.abs(e.y - CENTER) < 20, 'dragged in');
  },
  'snake.harvest.1': () => {
    const a = withNode('snake.harvest.1');
    const e = a.dummy(400, 0);
    for (let i = 0; i < 3000; i += 1) onPlayerKill(a.w, a.p, e, { source: 1, via });
    const berries = a.w.pickups.filter((x) => x.kind === 'berry');
    near(berries.length, 120, 0.25);
    assert.equal(berries[0].value, 15);
  },
  'snake.harvest.2': () => {
    const a = withNode('snake.harvest.2', { mates: ['hen'] });
    for (const q of a.w.players) q.hp = 40;
    a.seconds(5);
    near(a.p.hp, 46);
    a.w.pickups.push({ id: 1, kind: 'berry', x: a.p.x, y: a.p.y, vx: 0, vy: 0, value: 15, t: 1, dead: false });
    a.tick();
    near(a.w.players[1].hp, 55);
  },
  'snake.harvest.3': () => {
    const hit = (a: Arena, dome: boolean): number => {
      const mate = a.w.players[1];
      mate.stats.critChance = 0;
      mate.y = CENTER + 20;
      mate.input = { ...mate.input, ax: mate.x + 60, ay: mate.y };
      const e = a.dummy(60, 20);
      if (dome) a.press('secondary');
      mate.input = { ...mate.input, primary: true };
      a.tick();
      return lost(e);
    };
    const mates: ClassId[] = ['frog'];
    near(hit(withNode('snake.harvest.3', { mates }), true), SWING * 1.25);
    near(hit(withNode('snake.harvest.3', { mates }), false), SWING);
    near(hit(without('snake.harvest.3', { mates }), true), SWING);
  },
  'snake.harvest.4': () => {
    const a = withNode('snake.harvest.4');
    a.dummy(60, 0, { hp: 1, maxHp: 1 });
    attackOnce(a, 0.4);
    assert.ok(a.w.zones.some((z) => z.kind === 'spores'));
    const e = a.dummy(60, 0);
    a.seconds(3.2);
    near(lost(e), SLAM * 0.5 * 6, 0.18);
  },
  'snake.harvest.5': () => {
    const a = withNode('snake.harvest.5');
    a.p.build.delete('snake.harvest.2');
    a.p.stats.regen = 0;
    const e = a.dummy(80, 0);
    healPlayer(a.w, a.p, 20);
    a.seconds(1);
    near(lost(e), 80);
  },
  'snake.rampart.1': () => {
    const [b, n] = stat('snake.rampart.1', (a) => a.p.stats.maxHp);
    assert.equal(n - b, 20);
    const life = (a: Arena): number => {
      a.press('secondary');
      return a.w.zones[0].life;
    };
    assert.equal(life(without('snake.rampart.1')), 4);
    assert.equal(life(withNode('snake.rampart.1')), 6);
  },
  'snake.rampart.2': () => {
    const a = withNode('snake.rampart.2');
    a.press('secondary');
    const e = a.dummy(250, 0);
    a.shoot(150, 0, -200, 0, 10);
    a.seconds(1.5);
    near(lost(e), 30);
    assert.equal(a.p.hp, a.p.stats.maxHp);
  },
  'snake.rampart.3': () => {
    near(stat('snake.rampart.3', (a) => a.p.stats.armor)[1], 0.1);
    const a = withNode('snake.rampart.3');
    a.p.hp = 50;
    a.input({ mx: 1 });
    a.seconds(4);
    near(a.p.hp, 54);
    a.input({ mx: 0 });
    a.seconds(1);
    const hp = a.p.hp;
    a.seconds(4);
    near(a.p.hp - hp, 8);
  },
  'snake.rampart.4': () => {
    const a = withNode('snake.rampart.4');
    const e = a.dummy(60, 0);
    a.press('secondary');
    a.seconds(3.1);
    near(lost(e), SLAM * 0.6 * 3);
    assert.ok(e.kx > 0, 'pushed outwards');
  },
  'snake.rampart.5': () => {
    const [b, n] = stat('snake.rampart.5', (a) => a.p.secondaryCdMax);
    near(n / b, 0.6);
    const a = withNode('snake.rampart.5');
    a.press('secondary');
    a.input({ mx: 1 });
    a.seconds(1);
    assert.ok(a.p.x > CENTER + 100);
    near(a.w.zones[0].x, a.p.x, 0.01);
  }
};

test('every skill node has a behaviour case', () => {
  assert.deepEqual(Object.keys(CASES).sort(), Object.keys(SKILL_NODES).sort());
  assert.equal(Object.keys(CASES).length, 60);
});

for (const cls of Object.values(CLASSES)) {
  for (const branch of cls.branches) {
    for (const node of branch.nodes) test(`${node.id} ${node.name}: ${node.description}`, CASES[node.id]);
  }
}
