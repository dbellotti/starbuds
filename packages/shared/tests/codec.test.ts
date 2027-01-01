import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  AFFIX_IDS, BOSS_KINDS, ENEMIES, MUTATION_IDS, Rng, SKILL_NODES, SnapshotDecoder, SnapshotEncoder, condenseEvents, cullSnapshot,
  decodeSnapshot, encodeSnapshot
} from '../src/index';
import type {
  EnemyKind, EnemySnap, GameEvent, PickupKind, PlayerSnap, ProjectileKind, ProjectileSnap, Snapshot, ZoneKind, ZoneSnap
} from '../src/index';

const KINDS = Object.keys(ENEMIES) as EnemyKind[];
const SHOTS: ProjectileKind[] = ['bolt', 'thunderbolt', 'egg', 'knife', 'glob', 'bale', 'orb', 'shard'];
const ZONES: ZoneKind[] = ['warn-circle', 'warn-line', 'dome', 'beam', 'storm', 'corpse-bomb'];
const PICKUPS: PickupKind[] = ['xp', 'xp-big', 'berry', 'chest', 'stardust'];
const FX = ['bolt-hit', 'arc', 'slam', 'stone-ring'] as const;

function player(r: Rng, id: number): PlayerSnap {
  return {
    id, x: r.range(0, 2300), y: r.range(0, 2300), vx: r.range(-520, 520), vy: r.range(-520, 520),
    aim: r.range(-Math.PI, Math.PI), status: r.pick(['alive', 'downed', 'dead'] as const),
    action: r.pick(['none', 'primary', 'secondary', 'ultimate', 'dash'] as const), actionT: r.range(0, 3),
    hp: r.range(0, 300), maxHp: r.int(50, 300), shield: r.range(0, 60), level: r.int(1, 40), xp: r.int(0, 900),
    xpNext: r.int(10, 4000), secondaryCd: r.range(0, 10), secondaryCdMax: r.range(1, 10), dashCharges: r.int(0, 4),
    dashMax: r.int(1, 4), dashCd: r.range(0, 2), ult: r.next(), revive: r.next(), bleedout: r.range(0, 25),
    invulnerable: r.chance(0.5), ack: r.int(0, 100000), moveSpeed: r.range(100, 260)
  };
}
function enemy(r: Rng, id: number): EnemySnap {
  return {
    id, kind: r.pick(KINDS), x: r.range(0, 2300), y: r.range(0, 2300), vx: r.range(-200, 200), vy: r.range(-200, 200),
    aim: r.range(-7, 7), hp: r.next(), shield: r.next(),
    action: r.pick(['idle', 'move', 'windup', 'attack', 'recover', 'stunned', 'hidden'] as const),
    actionT: r.range(0, 4), awakened: r.chance(0.5), elite: r.chance(0.2),
    affixes: AFFIX_IDS.filter(() => r.chance(0.2)), scale: r.range(0.5, 2), slowed: r.chance(0.3),
    bleeding: r.chance(0.3), phase: r.int(0, 3)
  };
}
const shot = (r: Rng, id: number): ProjectileSnap => ({
  id, kind: r.pick(SHOTS), hostile: r.chance(0.5), x: r.range(0, 2300), y: r.range(0, 2300), vx: r.range(-600, 600),
  vy: r.range(-600, 600), radius: r.range(2, 30), z: r.range(0, 80), owner: r.int(0, 9000)
});
const zone = (r: Rng, id: number): ZoneSnap => ({
  id, kind: r.pick(ZONES), hostile: r.chance(0.5), x: r.range(0, 2300), y: r.range(0, 2300), radius: r.range(0, 300),
  angle: r.range(-30, 30), length: r.range(0, 700), width: r.range(0, 60), t: r.range(0, 5), life: r.range(0, 9),
  owner: r.int(0, 4)
});
function event(r: Rng): GameEvent {
  const x = r.range(0, 2300);
  const y = r.range(0, 2300);
  const p = r.int(1, 4);
  const all: GameEvent[] = [
    { type: 'hit', target: r.int(100, 9000), x, y, amount: r.int(0, 5000), crit: r.chance(0.5), source: r.int(0, 4) },
    { type: 'hurt', player: p, amount: r.int(0, 90), x, y },
    { type: 'heal', player: p, amount: r.int(0, 90) },
    { type: 'kill', kind: r.pick(KINDS), x, y, elite: r.chance(0.5), awakened: r.chance(0.5), source: r.int(0, 4) },
    { type: 'fx', fx: r.pick(FX), x, y, x2: x, y2: y, radius: r.int(0, 200), owner: r.int(0, 4) },
    { type: 'fx', fx: 'arc', x, y, x2: r.range(0, 2300), y2: r.range(0, 2300), radius: 0, owner: 1 },
    { type: 'cast', player: p, ability: r.pick(['primary', 'dash', 'ultimate'] as const), combo: r.int(0, 2) },
    { type: 'enemy-cast', id: r.int(100, 9000), kind: r.pick(KINDS), x, y },
    { type: 'pickup', player: p, kind: r.pick(PICKUPS), x, y },
    { type: 'level-up', player: p, level: r.int(2, 40) },
    { type: 'card-taken', player: p, cardId: r.pick([...MUTATION_IDS, ...Object.keys(SKILL_NODES), 'unknown-\u00e9']) },
    { type: 'downed', player: p }, { type: 'revived', player: p }, { type: 'died', player: p },
    { type: 'shard-start', index: r.int(0, 2) }, { type: 'shard-done', index: r.int(0, 2) },
    { type: 'boss-spawn', kind: r.pick(BOSS_KINDS) }, { type: 'boss-phase', phase: r.int(0, 2) },
    { type: 'boss-dead', kind: r.pick(BOSS_KINDS), x, y }, { type: 'rift-open', x, y }, { type: 'ping', player: p, x, y }
  ];
  return r.pick(all);
}
const list = <T>(r: Rng, max: number, first: number, make: (r: Rng, id: number) => T): T[] => {
  let id = first;
  return Array.from({ length: r.int(0, max) }, () => make(r, (id += r.int(1, 300))));
};

function randomSnapshot(r: Rng, tick: number): Snapshot {
  return {
    tick, paused: r.chance(0.2),
    stage: {
      index: r.int(0, 2), phase: r.pick(['intro', 'hunt', 'boss', 'cleared'] as const), timer: r.range(0, 240),
      threat: r.range(0, 40), bossId: r.int(0, 9000),
      shards: list(r, 5, 0, () => ({
        x: r.range(0, 2300), y: r.range(0, 2300), progress: r.next(), done: r.chance(0.5), active: r.chance(0.5)
      })),
      rift: r.chance(0.5) ? { x: r.range(0, 2300), y: r.range(0, 2300), progress: r.next() } : null
    },
    players: [1, 2, 3, 4].slice(0, r.int(1, 4)).map((id) => player(r, id)),
    enemies: list(r, 40, 100, enemy), projectiles: list(r, 40, 100, shot), zones: list(r, 12, 100, zone),
    orbitals: list(r, 8, 100, (q, id) => ({
      id, kind: q.pick(['chick', 'satellite', 'boulder'] as const), owner: 1, x: q.range(0, 2300), y: q.range(0, 2300)
    })),
    pickups: list(r, 40, 100, (q, id) => ({ id, kind: q.pick(PICKUPS), x: q.range(0, 2300), y: q.range(0, 2300) })),
    events: Array.from({ length: r.int(0, 20) }, () => event(r))
  };
}

/** Largest allowed error by field name; everything else must match exactly. */
const SLACK: Record<string, number> = {
  x: 0.52, y: 0.52, x2: 0.52, y2: 0.52, vx: 7, vy: 7, aim: 0.13, hp: 0.51, shield: 1, actionT: 0.07, ult: 0.006,
  revive: 0.006, secondaryCd: 0.06, secondaryCdMax: 0.02, dashCd: 0.06, bleedout: 0.06, moveSpeed: 0.02, scale: 0.02,
  radius: 0.51, z: 0.13, angle: 0.003, length: 0.4, width: 0.01, t: 0.06, life: 0.01, progress: 0.003, timer: 0.06,
  threat: 0.04
};
function same(actual: unknown, expected: unknown, path = ''): void {
  if (typeof expected === 'number' && typeof actual === 'number') {
    const key = path.split('.').pop() ?? '';
    let diff = Math.abs(actual - expected);
    if (key === 'aim') diff = Math.abs(Math.atan2(Math.sin(actual - expected), Math.cos(actual - expected)));
    const slack = /enemies.*(hp|shield)$/.test(path) ? 1 / 255 : (SLACK[key] ?? 0);
    assert.ok(diff <= slack + 1e-9, `${path}: got ${actual}, wanted ${expected}`);
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual));
    assert.equal(actual.length, expected.length, `${path} length`);
    expected.forEach((e, i) => same(actual[i], e, `${path}[${i}]`));
  } else if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object', path);
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path);
    for (const [k, v] of Object.entries(expected)) same((actual as Record<string, unknown>)[k], v, `${path}.${k}`);
  } else {
    assert.equal(actual, expected, path);
  }
}

test('full snapshots round-trip within quantisation (400 random worlds)', () => {
  const r = new Rng(1);
  for (let i = 0; i < 400; i += 1) {
    const s = randomSnapshot(r, r.int(0, 100000));
    same(decodeSnapshot(encodeSnapshot(s)), s);
  }
});

/** Moves everything plausibly, with occasional teleports, deaths and spawns. */
function advance(r: Rng, s: Snapshot, ticks: number): Snapshot {
  const dt = ticks / 30;
  const step = <T extends { x: number; y: number; vx: number; vy: number }>(e: T): T => {
    const turn = r.chance(0.15);
    const jump = r.chance(0.02) ? 200 : 0;
    return {
      ...e, x: e.x + e.vx * dt + r.range(-jump, jump), y: e.y + e.vy * dt, vx: turn ? r.range(-150, 150) : e.vx,
      vy: turn ? r.range(-150, 150) : e.vy
    };
  };
  const fresh = randomSnapshot(r, s.tick + ticks);
  const churn = <T extends { id: number }>(old: T[], extra: T[]): T[] => {
    const top = Math.max(100, ...old.map((e) => e.id));
    return [...old.filter(() => !r.chance(0.05)), ...extra.slice(0, 2).map((e, i) => ({ ...e, id: top + i + 1 }))];
  };
  return {
    ...fresh,
    stage: { ...s.stage, timer: Math.max(0, s.stage.timer - dt), rift: r.chance(0.1) ? fresh.stage.rift : s.stage.rift },
    players: s.players.map((p) => ({ ...step(p), ack: p.ack + r.int(0, 3), aim: r.range(-3, 3), actionT: p.actionT + dt })),
    enemies: churn(s.enemies.map((e) => ({ ...step(e), actionT: e.actionT + dt, hp: r.chance(0.1) ? r.next() : e.hp })), fresh.enemies),
    projectiles: churn(s.projectiles.map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt })), fresh.projectiles),
    zones: churn(s.zones.map((z) => ({ ...z, t: z.t + dt, angle: z.angle + 0.4 })), fresh.zones),
    pickups: churn(s.pickups, fresh.pickups)
  };
}

test('deltas follow a changing world and never drift, with frames skipped at random', () => {
  for (let seed = 0; seed < 8; seed += 1) {
    const r = new Rng(seed);
    const enc = new SnapshotEncoder();
    const dec = new SnapshotDecoder();
    let s = randomSnapshot(r, 10);
    let deltas = 0;
    for (let i = 0; i < 250; i += 1) {
      s = advance(r, s, r.int(0, 4));
      if (r.chance(0.2)) continue; // slow client: this frame is never encoded
      const bytes = enc.encode(s);
      deltas += bytes[0] & 1;
      const out = dec.decode(bytes);
      assert.ok(out);
      same(out, s);
    }
    assert.ok(deltas > 150);
  }
});

test('unrelated consecutive snapshots still delta correctly, including id reuse and time going backwards', () => {
  const r = new Rng(77);
  const enc = new SnapshotEncoder();
  const dec = new SnapshotDecoder();
  for (let i = 0; i < 300; i += 1) {
    const s = randomSnapshot(r, r.int(0, 5000));
    const out = dec.decode(enc.encode(s));
    assert.ok(out);
    same(out, s);
  }
});

test('a decoder without the baseline asks for nothing and recovers on the next full frame', () => {
  const r = new Rng(5);
  const enc = new SnapshotEncoder();
  const s = randomSnapshot(r, 10);
  enc.encode(s);
  const late = new SnapshotDecoder();
  assert.equal(late.decode(enc.encode({ ...s, tick: 12 })), null);
  enc.reset();
  assert.ok(late.decode(enc.encode({ ...s, tick: 14 })));
});

test('garbage, NaN and truncation never hang or corrupt silently', () => {
  const r = new Rng(6);
  const s = randomSnapshot(r, 10);
  const bytes = encodeSnapshot(s);
  for (let n = 0; n < bytes.length; n += 1) assert.throws(() => decodeSnapshot(bytes.subarray(0, n)), RangeError);
  for (let i = 0; i < 2000; i += 1) {
    const junk = Uint8Array.from({ length: r.int(0, 200) }, () => r.int(0, 255));
    try {
      new SnapshotDecoder().decode(junk);
    } catch (error) {
      assert.ok(error instanceof RangeError, String(error));
    }
  }
  const bad = { ...s, enemies: [{ ...enemy(r, 200), x: NaN, y: Infinity, vx: -Infinity, hp: NaN }] };
  const out = decodeSnapshot(encodeSnapshot(bad)).enemies[0];
  assert.ok(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.vx));
});

test('the encoder keeps no reference to live objects', () => {
  const r = new Rng(9);
  const s = randomSnapshot(r, 10);
  s.players = [player(r, 1)];
  const enc = new SnapshotEncoder();
  const dec = new SnapshotDecoder();
  dec.decode(enc.encode(s));
  for (let i = 0; i < 20; i += 1) {
    s.tick += 2;
    s.players[0].x += 11.5; // same object, mutated in place: the old prototype's bug
    const out = dec.decode(enc.encode(s));
    assert.ok(Math.abs((out?.players[0].x ?? 0) - s.players[0].x) < 0.05);
  }
});

test('interest: far things vanish, bosses, players and own hits do not', () => {
  const r = new Rng(3);
  const s = randomSnapshot(r, 10);
  s.players = [{ ...player(r, 1), x: 300, y: 300, status: 'alive' }, { ...player(r, 2), x: 2000, y: 2000, status: 'alive' }];
  s.enemies = [
    { ...enemy(r, 101), kind: 'fox', x: 400, y: 300 }, { ...enemy(r, 102), kind: 'fox', x: 2000, y: 2000 },
    { ...enemy(r, 103), kind: 'howler', x: 2000, y: 2000 }
  ];
  s.events = [
    { type: 'hit', target: 102, x: 2000, y: 2000, amount: 1, crit: false, source: 1 },
    { type: 'hit', target: 102, x: 2000, y: 2000, amount: 1, crit: false, source: 2 }
  ];
  const one = cullSnapshot(s, [1]);
  assert.deepEqual(one.enemies.map((e) => e.id), [101, 103]);
  assert.equal(one.players.length, 2);
  assert.equal(one.events.length, 1);
  const [me] = s.players;
  s.enemies.push({ ...enemy(r, 104), kind: 'fox', x: me.x, y: me.y - 700 });
  assert.ok(!cullSnapshot(s, [1]).enemies.some((e) => e.id === 104));
  assert.ok(cullSnapshot(s, [1], 1.9).enemies.some((e) => e.id === 104), 'an upright screen shows more ground');
  s.enemies.pop();
  s.players[0].status = 'dead';
  assert.deepEqual(cullSnapshot(s, [1]).enemies.map((e) => e.id), [102, 103]);
});

/** A steering horde: worst realistic case for deltas. */
function horde(r: Rng, spread: number): { step(): Snapshot } {
  const cx = 1150;
  let tick = 0;
  let nextId = 1000;
  const foes = Array.from({ length: 120 }, (_, i) => ({
    ...enemy(r, 100 + i), x: cx + r.range(-spread, spread), y: cx + r.range(-spread, spread)
  }));
  const newShot = (): ProjectileSnap & { ttl: number } => {
    const a = r.range(0, 6.28);
    return {
      ...shot(r, (nextId += 1)), x: cx + r.range(-spread, spread), y: cx + r.range(-spread, spread),
      vx: Math.cos(a) * 320, vy: Math.sin(a) * 320, ttl: r.range(0.3, 1.5)
    };
  };
  let shots = Array.from({ length: 80 }, newShot);
  const heroes = [1, 2, 3, 4].map((id) => ({ ...player(r, id), x: cx, y: cx, status: 'alive' as const }));
  return {
    step() {
      tick += 2;
      const events: GameEvent[] = [];
      for (const h of heroes) {
        const a = tick / 40 + h.id;
        h.vx = Math.cos(a) * 150;
        h.vy = Math.sin(a) * 150;
        h.x += h.vx / 15;
        h.y += h.vy / 15;
        h.aim = a * 2;
        h.ack += 2;
        h.actionT = (h.actionT + 2 / 30) % 0.3;
      }
      for (const e of foes) {
        const h = heroes[e.id % 4];
        const a = Math.atan2(h.y - e.y, h.x - e.x) + Math.sin(tick / 20 + e.id) * 0.8;
        e.vx = Math.cos(a) * 110;
        e.vy = Math.sin(a) * 110;
        e.aim = a;
        e.x += e.vx / 15;
        e.y += e.vy / 15;
        e.actionT += 2 / 30;
        if (Math.hypot(h.x - e.x, h.y - e.y) < 30) e.x += r.range(-spread, spread);
        if (r.chance(0.05)) {
          e.hp = r.next();
          events.push({ type: 'hit', target: e.id, x: e.x, y: e.y, amount: 22, crit: false, source: 1 });
        }
      }
      for (const p of shots) {
        p.x += p.vx / 15;
        p.y += p.vy / 15;
        p.ttl -= 1 / 15;
      }
      shots = shots.map((p) => (p.ttl > 0 ? p : newShot()));
      return {
        tick, paused: false,
        stage: {
          index: 0, phase: 'hunt', timer: 200 - tick / 30, threat: tick / 100, bossId: 0, rift: null,
          shards: [{ x: 9, y: 9, progress: 0, done: false, active: false }]
        },
        players: heroes, enemies: foes, projectiles: shots.map(({ ttl: _ttl, ...p }) => p), zones: [], orbitals: [],
        pickups: Array.from({ length: 100 }, (_, i) => ({ id: 20000 + i, kind: 'xp' as const, x: 700 + i * 9, y: 1150 })),
        events
      };
    }
  };
}

for (const [name, spread, budget] of [['spread over the map', 1050, 25], ['all on one screen', 400, 25]] as const) {
  test(`bandwidth: 120 enemies and 80 projectiles ${name} stay under ${budget} kB/s`, () => {
    const world = horde(new Rng(4), spread);
    const enc = new SnapshotEncoder();
    const dec = new SnapshotDecoder();
    let bytes = 0;
    let ms = 0;
    for (let i = 0; i < 300; i += 1) {
      const s = world.step();
      const seen = cullSnapshot(s, [1]);
      const t = performance.now();
      const frame = enc.encode(seen, s.players[0]);
      ms += performance.now() - t;
      bytes += frame.length + 4; // websocket header
      const out = dec.decode(frame);
      assert.ok(out);
      assert.equal(out.enemies.length, seen.enemies.length);
    }
    const rate = bytes / 300 * 15 / 1000;
    console.log(`  ${name}: ${rate.toFixed(1)} kB/s, ${(bytes / 300).toFixed(0)} B per snapshot, encode ${(ms / 300).toFixed(2)} ms`);
    assert.ok(rate < budget, `${rate} kB/s`);
  });
}

test('245 events per tick from four extreme builds stay inside the budget and lose nothing that matters', () => {
  const r = new Rng(12);
  const world = horde(r, 400);
  const enc = new SnapshotEncoder();
  const dec = new SnapshotDecoder();
  let bytes = 0;
  let sentKey = 0;
  let gotKey = 0;
  const isKey = (e: GameEvent): boolean => !['hit', 'fx', 'pickup', 'enemy-cast', 'heal', 'cast'].includes(e.type);
  for (let i = 0; i < 300; i += 1) {
    const s = world.step();
    s.events = Array.from({ length: 490 }, (): GameEvent => {
      const e = s.enemies[r.int(0, 119)];
      const roll = r.next();
      if (roll < 0.62) {
        return { type: 'hit', target: e.id, x: e.x, y: e.y, amount: r.int(5, 900), crit: r.chance(0.4), source: r.int(1, 4) };
      }
      if (roll < 0.985) {
        return { type: 'fx', fx: r.pick(FX), x: e.x, y: e.y, x2: e.x + 40, y2: e.y, radius: r.int(0, 90), owner: r.int(1, 4) };
      }
      return { type: 'kill', kind: e.kind, x: e.x, y: e.y, elite: false, awakened: false, source: 1 };
    });
    s.events.push({ type: 'downed', player: 2 }, { type: 'shard-done', index: 1 }, { type: 'hurt', player: 3, amount: 4, x: 1, y: 1 });
    const seen = cullSnapshot(s, [1]);
    sentKey += s.events.filter((e) => isKey(e) && (e.type !== 'kill' || (Math.abs(e.x - s.players[0].x) < 640 && Math.abs(e.y - s.players[0].y) < 480))).length;
    const frame = enc.encode(seen, s.players[0]);
    bytes += frame.length + 4;
    gotKey += dec.decode(frame)?.events.filter(isKey).length ?? 0;
  }
  const rate = (bytes / 300) * 15 / 1000;
  console.log(`  extreme builds: ${rate.toFixed(1)} kB/s`);
  assert.ok(rate < 25, `${rate} kB/s`);
  assert.equal(gotKey, sentKey);
});

test('merged hits keep the total and stay in front of the kill they caused', () => {
  const at = { x: 5, y: 6 };
  const events: GameEvent[] = [];
  for (let i = 0; i < 30; i += 1) events.push({ type: 'hit', target: 7, x: i, y: 0, amount: 10, crit: false, source: 1 });
  events.push({ type: 'hit', target: 7, ...at, amount: 10, crit: true, source: 1 });
  events.push({ type: 'kill', kind: 'fox', ...at, elite: false, awakened: false, source: 1 });
  const out = condenseEvents(events, [{ id: 1, x: 0, y: 0 }]);
  assert.equal(out.length, 3);
  assert.deepEqual(out.map((e) => (e.type === 'hit' ? e.amount : 0)), [300, 10, 0]);
  assert.deepEqual(out[1], { type: 'hit', target: 7, ...at, amount: 10, crit: true, source: 1 });
  assert.equal(events[0].type === 'hit' && events[0].amount, 10, 'the shared originals are untouched');
});

test('interest: two people at one screen are shown what is around either of them', () => {
  const r = new Rng(4);
  const s = randomSnapshot(r, 1);
  s.players = [0, 1000, 3000].map((x, i) => ({ ...player(r, i + 1), x, y: 0, status: 'alive' as const }));
  s.enemies = [100, 1100, 3100].map((x, i) => ({ ...enemy(r, 101 + i), kind: 'fox' as const, x, y: 0 }));
  const near = (ids: number[]): number[] => cullSnapshot(s, ids).enemies.map((e) => e.x);
  assert.deepEqual(near([1]), [100]);
  assert.deepEqual(near([1, 2]), [100, 1100]);
  s.players[0].status = 'dead';
  assert.deepEqual(near([1, 2]), [1100], 'one of them is still standing, so they are not spectating');
  s.players[1].status = 'dead';
  assert.deepEqual(near([1, 2]), [3100]);
});
