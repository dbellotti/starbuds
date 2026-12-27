import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLASSES, MUTATIONS, MUTATION_IDS } from '@starbuds/shared';
import type { ClassId } from '@starbuds/shared';

import { CENTER, arena, lost, near } from './heroes.helpers';
import type { Arena } from './heroes.helpers';
import { damageEnemy, damagePlayer } from '../src/combat';
import { grantXp, onPlayerKill } from '../src/players';
import type { Stats } from '../src/types';

const via = 'primary' as const;
const AIM = { ax: CENTER + 60, ay: CENTER };

function setup(classId: ClassId, ...cards: string[]): Arena {
  const a = arena(classId, { cards });
  a.input(AIM);
  return a;
}

/** Stat after taking the card, minus before. */
function delta(id: string, key: keyof Stats): number {
  const stat = (cards: string[]): number => arena('hen', { cards, crits: true }).p.stats[key];
  return stat([id]) - stat([]);
}

const CASES: Record<string, () => void> = {
  'third-eye': () => {
    near(delta('third-eye', 'critChance'), 0.07);
    const a = arena('hen', { cards: Array(5).fill('third-eye'), crits: true });
    const e = a.dummy(100, 0);
    for (let i = 0; i < 2000; i += 1) damageEnemy(a.w, e, 1, { source: 1, via });
    near(a.w.events.filter((x) => x.type === 'hit' && x.crit).length / 2000, 0.4, 0.1);
  },
  'swollen-lobe': () => {
    near(delta('swollen-lobe', 'damage'), 0.12);
    const a = setup('hen', 'swollen-lobe');
    const e = a.dummy(80, 0);
    a.press('primary');
    a.seconds(1);
    near(lost(e), CLASSES.hen.primary.damage * 1.12);
  },
  twitch: () => {
    near(delta('twitch', 'attackSpeed'), 0.12);
    const shots = (a: Arena): number => {
      a.input({ primary: true });
      a.seconds(20);
      return a.w.events.filter((x) => x.type === 'cast').length;
    };
    near(shots(setup('hen', 'twitch')) / shots(setup('hen')), 1.12);
  },
  'extra-hearts': () => assert.equal(delta('extra-hearts', 'maxHp'), 20),
  'long-legs': () => {
    const travel = (a: Arena): number => {
      a.input({ mx: 1 });
      a.seconds(3);
      return a.p.x - CENTER;
    };
    near(travel(setup('hen', 'long-legs')) / travel(setup('hen')), 1.07);
  },
  'wide-mind': () => {
    near(delta('wide-mind', 'area'), 0.14);
    const a = setup('snake', 'wide-mind');
    const e = a.dummy(60, 72);
    a.press('primary');
    a.seconds(0.5);
    assert.ok(lost(e) > 0, 'just out of reach without it');
  },
  'quick-study': () => {
    near(setup('hen', 'quick-study').p.secondaryCdMax, CLASSES.hen.secondary.cooldown / 1.15);
    const charge = (a: Arena): number => {
      damageEnemy(a.w, a.dummy(80, 0), 100, { source: 1, via });
      return a.p.ult;
    };
    near(charge(setup('hen', 'quick-study')) / charge(setup('hen')), 1.15);
  },
  shell: () => {
    const a = setup('hen', 'shell');
    damagePlayer(a.w, a.p, 50, null, 0, 0);
    near(a.p.hp, CLASSES.hen.maxHp - 47);
  },
  lodestone: () => {
    near(delta('lodestone', 'magnet'), 0.4);
    const a = setup('hen', 'lodestone');
    grantXp(a.w, a.p, 10);
    near(a.p.xp, 10.8);
    const pulled = (b: Arena): boolean => {
      b.w.pickups.push({ id: 1, kind: 'xp', x: CENTER + 90, y: CENTER, vx: 0, vy: 0, value: 1, t: 1, dead: false });
      b.seconds(1);
      return b.w.pickups.length === 0;
    };
    assert.equal(pulled(a), true);
    assert.equal(pulled(setup('hen')), false);
  },
  'moss-coat': () => {
    const a = setup('hen', 'moss-coat');
    a.p.hp = 20;
    a.seconds(10);
    near(a.p.hp, 28);
  },
  'extra-tail': () => {
    const a = setup('hen', 'extra-tail');
    assert.equal(a.p.dashCharges, 2);
    a.press('dash');
    a.seconds(0.3);
    a.press('dash');
    assert.ok(a.p.dashT > 0, 'second dash straight away');
  },
  'split-thought': () => {
    near(delta('split-thought', 'damage'), -0.1);
    for (const c of ['hen', 'bat', 'snake'] as const) {
      const shots = (a: Arena): number => {
        a.press('primary');
        return a.w.projectiles.length;
      };
      assert.equal(shots(setup(c, 'split-thought')) - shots(setup(c)), 1, c);
    }
    const a = setup('frog', 'split-thought');
    const e = a.dummy(50, 0);
    a.press('primary');
    a.seconds(1);
    near(lost(e), CLASSES.frog.primary.damage * 0.9 * 1.5);
  },
  'needle-mind': () => {
    near(delta('needle-mind', 'damage'), 0.08);
    assert.equal(delta('needle-mind', 'pierce'), 1);
    const a = setup('hen', 'needle-mind');
    const second = [a.dummy(50, 0), a.dummy(90, 0)][1];
    a.press('primary');
    a.seconds(1);
    assert.ok(lost(second) > 0);
    const reach = (b: Arena): number => {
      const e = b.dummy(88, 0);
      b.press('primary');
      return lost(e);
    };
    assert.equal(reach(setup('frog')), 0);
    assert.ok(reach(setup('frog', 'needle-mind')) > 0);
  },
  'psi-leech': () => {
    const a = setup('hen', 'psi-leech');
    a.p.hp = 20;
    const e = a.dummy(80, 0);
    a.tick();
    damageEnemy(a.w, e, 100, { source: 1, via });
    near(a.p.hp, 22);
    damageEnemy(a.w, e, 100, { source: 1, via: 'proc' });
    near(a.p.hp, 22, 0, 'procs do not heal');
    damageEnemy(a.w, e, 1e5, { source: 1, via });
    near(a.p.hp, 25, 0.01, 'capped at 5 a second');
  },
  'hot-coals': () => {
    const a = setup('hen', 'hot-coals');
    a.input({ mx: 1 });
    a.press('dash');
    a.input({ mx: 0 });
    a.seconds(0.3);
    const fires = a.w.zones.filter((z) => z.kind === 'fire');
    assert.ok(fires.length >= 3);
    assert.equal(fires[0].life, 3);
    const e = a.dummy(0, 0, { x: fires[1].x, y: fires[1].y });
    a.seconds(1.9);
    near(lost(e), 48, 0.26);
    a.seconds(1.5);
    assert.equal(a.w.zones.length, 0);
  },
  'frost-breath': () => {
    const a = setup('hen', 'frost-breath');
    let chilled = 0;
    for (let i = 0; i < 1000; i += 1) {
      const e = a.dummy(300, 0);
      damageEnemy(a.w, e, 1, { source: 1, via });
      if (e.slowT > 0) chilled += 1;
      if (e.slowT > 0) near(e.slow, 0.4);
      if (e.slowT > 0) near(e.slowT, 2);
    }
    near(chilled, 150, 0.25);
  },
  volatile: () => {
    const a = setup('hen', 'volatile');
    for (let i = 0; i < 1000; i += 1) onPlayerKill(a.w, a.p, a.dummy(400, 0), { source: 1, via });
    near(a.w.zones.length, 200, 0.2);
    const b = setup('hen', 'volatile');
    b.p.build.set('volatile', 5); // certain
    const e = b.dummy(140, 0);
    const v = b.dummy(100, 0, { hp: 1, maxHp: 1 });
    b.tick();
    damageEnemy(b.w, v, 5, { source: 1, via });
    b.seconds(0.4);
    near(lost(e), 40);
  },
  'glass-skull': () => {
    near(delta('glass-skull', 'damage'), 0.35);
    near(setup('hen', 'glass-skull').p.stats.maxHp, CLASSES.hen.maxHp * 0.8, 0.01);
  },
  satellite: () => {
    const a = setup('hen', 'satellite', 'satellite');
    const e = a.dummy(0, 76);
    a.seconds((2 * Math.PI) / 3.4);
    assert.equal(a.w.orbitals.filter((o) => o.kind === 'satellite').length, 2);
    near(lost(e), 40, 0.51);
    near(lost(e) % 20, 0);
  },
  grudge: () => {
    const a = setup('hen', 'grudge');
    const e = a.dummy(60, 0);
    a.tick();
    damagePlayer(a.w, a.p, 5, null, 0, 0);
    near(lost(e), 60);
  },
  echo: () => {
    let doubles = 0;
    const a = setup('hen', 'echo');
    for (let i = 0; i < 300; i += 1) {
      a.p.secondaryCd = 0;
      a.w.events = [];
      a.press('secondary');
      a.seconds(0.5);
      doubles += a.w.events.filter((x) => x.type === 'cast' && x.ability === 'secondary').length - 1;
    }
    near(doubles, 60, 0.35);
  },
  'time-debt': () => {
    const a = setup('hen', 'time-debt');
    const e = a.dummy(60, 0);
    let bubbles = 0;
    let wasOpen = false;
    let shotSeen = false;
    for (let i = 0; i < 46 * 30; i += 1) {
      a.tick();
      const open = a.w.zones.some((z) => z.kind === 'time-bubble');
      if (open && !wasOpen) bubbles += 1;
      if (open && !shotSeen) {
        shotSeen = true;
        const shot = a.shoot(100, 0, 0, 100);
        a.tick(15);
        near(shot.y - CENTER, 20, 0.02, 'shots crawl');
        near(e.slow, 0.6);
      }
      wasOpen = open;
    }
    assert.equal(bubbles, 4, 'at 3, 17, 31 and 45 s');
  },
  'chain-mind': () => {
    const a = setup('hen', 'chain-mind');
    const e = a.dummy(100, 0);
    const pack = [a.dummy(100, 40), a.dummy(100, -40), a.dummy(140, 0), a.dummy(140, 90)];
    a.tick();
    damageEnemy(a.w, e, 100, { source: 1, via });
    assert.deepEqual(pack.map((x) => Math.round(lost(x))), [25, 25, 25, 0]);
    near(lost(e), 100);
  },
  'second-meteor': () => {
    const a = setup('hen', 'second-meteor');
    const e = a.dummy(100, 0);
    const far = a.dummy(300, 0);
    a.seconds(9);
    near(lost(e), 180);
    a.seconds(10);
    near(lost(e), 360);
    assert.equal(lost(far), 0);
  },
  overmind: () => {
    for (const key of ['damage', 'attackSpeed', 'area', 'cooldown'] as const) near(delta('overmind', key), 0.15);
  }
};

test('every mutation has a behaviour case', () => {
  assert.deepEqual(Object.keys(CASES).sort(), [...MUTATION_IDS].sort());
  assert.equal(MUTATION_IDS.length, 25);
});

for (const id of MUTATION_IDS) test(`${id}: ${MUTATIONS[id].description}`, CASES[id]);
