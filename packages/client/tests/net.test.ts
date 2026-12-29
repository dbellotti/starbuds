import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLASSES, DASH_SPEED, Rng, SnapshotDecoder, SnapshotEncoder, TETHER_X, TICK_DT, emptyInput, emptyProfile } from '@starbuds/shared';
import type { ClassId, GameEvent, LevelData, PlayerInput, PlayerSnap, ServerMessage, Snapshot } from '@starbuds/shared';
import { Room, World, parseClientMessage } from '@starbuds/sim';

import { Predictor } from '../src/net/predictor';
import { Timeline } from '../src/net/timeline';

interface Shown {
  tick: number;
  x: number;
  y: number;
}

/**
 * Runs a real Room against a real Predictor over a fake wire: `delay()` ticks each way, order preserved, snapshots
 * through the real codec. No clocks, so every run is identical.
 */
function session(classId: ClassId, ticks: number, delay: () => number, drive: (tick: number, me: Shown) => Partial<PlayerInput>) {
  const room = new Room({ code: 'T', solo: false, makeSeed: () => 7, makeToken: () => 't' });
  let now = 0;
  let level: LevelData | null = null;
  const enc = new SnapshotEncoder();
  const dec = new SnapshotDecoder();
  const down: Array<{ at: number; snap: Snapshot }> = [];
  const up: Array<{ at: number; input: PlayerInput }> = [];
  const arrive = (queue: Array<{ at: number }>): number => Math.max(now + delay(), queue.at(-1)?.at ?? 0);
  const hello = parseClientMessage({ type: 'hello', protocol: 1, name: 'A', room: null, profile: emptyProfile(), token: null });
  assert.ok(hello?.type === 'hello');
  const joined = room.join({
    send(m: ServerMessage) {
      if (m.type === 'level') level = m.level;
      if (m.type === 'snapshot') {
        const snap = dec.decode(enc.encode(m.snapshot));
        assert.ok(snap);
        down.push({ at: arrive(down), snap });
      }
    }
  }, hello);
  assert.ok(joined.ok);
  room.receive(1, { type: 'pick-class', classId }, 0);
  room.receive(1, { type: 'start' }, 0);
  const { world } = room;
  assert.ok(world);

  const predictor = new Predictor(classId);
  const shown: Shown[] = [];
  const casts: Array<{ tick: number; ability: string; from: 'predicted' | 'server' }> = [];
  const me = {} as PlayerSnap;
  for (now = 1; now <= ticks; now += 1) {
    // No foes: this measures prediction, not fighting.
    world.enemies = [];
    world.projectiles = world.projectiles.filter((p) => !p.hostile);
    world.stage.timer = 100;
    for (const p of world.players) {
      p.hp = p.stats.maxHp;
      world.drafts.delete(p.id);
    }
    while (up.length > 0 && up[0].at <= now) room.receive(1, { type: 'input', input: up.shift()?.input }, now * 33.3);
    room.tick(now * 33.3);
    while (down.length > 0 && down[0].at <= now) {
      const s = down.shift()?.snap;
      const mine = s?.players[0];
      assert.ok(s && mine && level);
      predictor.correct(level, mine, s.paused);
      Object.assign(me, mine);
      for (const e of s.events) {
        if (e.type === 'cast' && !predictor.confirms(e.ability)) casts.push({ tick: now, ability: e.ability, from: 'server' });
      }
    }
    const last = shown.at(-1) ?? { tick: 0, x: 0, y: 0 };
    const input = { ...emptyInput(), ...drive(now, last), seq: now };
    up.push({ at: arrive(up), input });
    for (const c of predictor.step(level, input)) casts.push({ tick: now, ability: c.ability, from: 'predicted' });
    predictor.settle(33.3);
    predictor.apply(me, 1, now, input.ax, input.ay);
    if (me.id) shown.push({ tick: now, x: me.x, y: me.y });
  }
  return { predictor, shown, casts, world };
}

const jitter = (seed: number, base: number, spread: number): (() => number) => {
  const r = new Rng(seed);
  return () => base + r.int(0, spread);
};
const wander = (seed: number, dash: boolean): ((tick: number) => Partial<PlayerInput>) => {
  const r = new Rng(seed);
  let mx = 1;
  let my = 0;
  return (tick) => {
    if (tick % 9 === 0) {
      const a = r.range(0, 6.28);
      mx = Math.cos(a);
      my = Math.sin(a);
    }
    return { mx, my, ax: 2000, ay: 500, dash: dash && tick % 50 < 3 };
  };
};
const report = (name: string, p: Predictor): string => {
  const e = p.error;
  const line = `  ${name}: mean ${(e.sum / e.count).toFixed(3)}, worst ${e.worst.toFixed(1)}, over 2 units ${((100 * e.over2) / e.count).toFixed(1)}%`;
  console.log(line);
  return line;
};

test('steady 100 ms: prediction through walls, turns and dashes is exact', () => {
  for (const classId of ['hen', 'bat', 'snake', 'frog'] as const) {
    const { predictor } = session(classId, 900, () => 2, wander(3, true));
    report(classId, predictor);
    assert.ok(predictor.error.count > 300);
    assert.ok(predictor.error.worst < 0.1, `${classId} ${predictor.error.worst}`);
  }
});

test('100 ms with heavy jitter: corrections stay rare and small, and the picture never jerks', () => {
  const { predictor, shown } = session('hen', 1800, jitter(5, 1, 3), wander(4, false));
  report('jitter', predictor);
  const { error } = predictor;
  assert.ok(error.sum / error.count < 1.5);
  assert.ok(error.worst < 25);
  for (let i = 30; i < shown.length; i += 1) {
    const step = Math.hypot(shown[i].x - shown[i - 1].x, shown[i].y - shown[i - 1].y);
    assert.ok(step < 150 * TICK_DT * 2.2, `tick ${i} jumped ${step}`);
  }
});

test('Bullrush: predicted at once, exact against the sim, no correction afterwards', () => {
  const { predictor, shown, casts } = session('frog', 700, () => 2, (tick, me) => ({
    mx: 0.6, my: tick % 80 < 40 ? 0.8 : -0.8, ax: me.x + 100, ay: me.y + (tick % 120 < 60 ? 60 : -60), secondary: tick > 300 || tick % 170 === 100
  }));
  report('bullrush', predictor);
  assert.ok(predictor.error.worst < 0.1, String(predictor.error.worst));
  const start = casts.find((c) => c.ability === 'secondary');
  assert.ok(start && start.from === 'predicted' && start.tick === 100);
  assert.equal(casts.filter((c) => c.ability === 'secondary' && c.from === 'server').length, 0);
  const at = shown.findIndex((s) => s.tick === 100);
  const step = Math.hypot(shown[at + 2].x - shown[at + 1].x, shown[at + 2].y - shown[at + 1].y);
  assert.ok(Math.abs(step - DASH_SPEED * TICK_DT) < 1, `rush step ${step}`);
});

test('Phase Dive: lands the same tick, exactly where the sim puts it, and never slides back', () => {
  const { predictor, shown, casts } = session('bat', 700, () => 2, (tick, me) => ({
    mx: 0.3, my: 0.2, ax: me.x + (tick % 400 < 200 ? 300 : -300), ay: me.y + 90, secondary: tick > 300 || tick % 160 === 100
  }));
  report('dive', predictor);
  assert.ok(predictor.error.worst < 0.1, String(predictor.error.worst));
  const at = shown.findIndex((s) => s.tick === 100);
  const jump = Math.hypot(shown[at].x - shown[at - 1].x, shown[at].y - shown[at - 1].y);
  assert.ok(jump > 60, `jump ${jump}`);
  for (let i = at + 1; i < at + 30; i += 1) {
    assert.ok(Math.hypot(shown[i].x - shown[i - 1].x, shown[i].y - shown[i - 1].y) < 12, `slid at +${i - at}`);
  }
  assert.ok(casts.some((c) => c.ability === 'secondary' && c.from === 'predicted'));
  assert.ok(!casts.some((c) => c.ability === 'secondary' && c.from === 'server'));
});

test('a dive and a charge the client did not foresee snap into place without gliding', () => {
  const world = new World({ seed: 7, night: 1, solo: false, players: [{ id: 1, name: 'A', classId: 'bat', ranks: {} }] });
  for (const classId of ['bat', 'frog'] as const) {
    const base = structuredClone(world.snapshot([]).players[0]);
    const p = new Predictor(classId);
    p.correct(world.level, { ...base, ack: 0 }, false);
    for (let seq = 1; seq <= 4; seq += 1) p.step(world.level, { ...emptyInput(), seq });
    const moved = { ...base, ack: 3, x: base.x + 60, action: 'secondary' as const, actionT: 0.03, vx: classId === 'frog' ? DASH_SPEED : 0 };
    p.correct(world.level, moved, false);
    const out = { ...base };
    p.apply(out, 1, 4, 0, 0);
    assert.ok(out.x >= base.x + 59, `${classId} ${out.x - base.x}`);
  }
});

test('casts: each ability is heard exactly once', () => {
  const { casts, world } = session('hen', 900, jitter(2, 1, 2), (tick, me) => ({
    ax: me.x + 100, ay: me.y, primary: tick % 100 > 60, secondary: tick > 300, dash: tick % 70 === 5
  }));
  assert.ok(world.time > 20);
  const dashes = casts.filter((c) => c.ability === 'dash');
  assert.equal(dashes.length, 13);
  assert.ok(dashes.every((c) => c.from === 'predicted'));
  const eggs = casts.filter((c) => c.ability === 'secondary');
  assert.ok(eggs.length >= 3 && eggs.length <= 4, String(eggs.length));
  assert.ok(eggs.every((c, i) => i === 0 || c.tick - eggs[i - 1].tick > CLASSES.hen.secondary.cooldown * 30 - 10));
  const firsts = casts.filter((c) => c.ability === 'primary' && c.from === 'predicted');
  assert.ok(firsts.length >= 8);
  for (const f of firsts) assert.ok(!casts.some((c) => c !== f && c.ability === 'primary' && Math.abs(c.tick - f.tick) < 7), `doubled at ${f.tick}`);
});

/* ---------- Timeline ---------- */

const blank = (tick: number): Snapshot => ({
  tick, paused: false, stage: { index: 0, phase: 'hunt', timer: 9, threat: 0, shards: [], rift: null, bossId: 0 },
  players: [], enemies: [], projectiles: [], zones: [], orbitals: [], pickups: [], events: []
});
const fox = (id: number, x: number) => ({
  id, kind: 'fox' as const, x, y: 0, vx: 90, vy: 0, aim: 3, hp: 1, shield: 0, action: 'move' as const, actionT: 0,
  awakened: false, elite: false, affixes: [], scale: 1, slowed: false, bleeding: false, phase: 0
});
const at = (render: number, present = render + 3) => ({ render, present, impact: present });
const none = (): void => {};

test('timeline: smooth between snapshots, blinks do not slide, angles take the short way', () => {
  const t = new Timeline();
  t.push({ ...blank(10), enemies: [fox(1, 0), fox(2, 0)] }, [1], () => false);
  t.push({ ...blank(12), enemies: [{ ...fox(1, 6), aim: -3 }, fox(2, 300)] }, [1], () => false);
  const mid = t.build(at(11), [1], none);
  assert.ok(mid);
  assert.equal(mid.enemies[0].x, 3);
  assert.ok(Math.abs(Math.abs(mid.enemies[0].aim) - Math.PI) < 0.01);
  assert.equal(mid.enemies[1].x, 0);
  assert.equal(t.build(at(12), [1], none)?.enemies[1].x, 300);
});

test('timeline: own hits are immediate, the world waits, and a foe I killed is gone at once', () => {
  const t = new Timeline();
  t.push({ ...blank(10), enemies: [fox(5, 0), fox(6, 0)] }, [1], () => false);
  const events: GameEvent[] = [
    { type: 'hit', target: 5, x: 1, y: 0, amount: 9, crit: false, source: 1 },
    { type: 'kill', kind: 'fox', x: 1, y: 0, elite: false, awakened: false, source: 1 },
    { type: 'kill', kind: 'fox', x: 2, y: 0, elite: false, awakened: false, source: 2 }
  ];
  t.push({ ...blank(12), events }, [1], () => false);
  assert.equal(t.takeEvents(10).length, 2);
  assert.deepEqual(t.build(at(10.5), [1], none)?.enemies.map((e) => e.id), [6]);
  assert.equal(t.takeEvents(11.9).length, 0);
  assert.equal(t.takeEvents(12).length, 1);
});

test('timeline: hostile shots end up where they will hit, own shots live in the present', () => {
  const t = new Timeline();
  const shot = (id: number, hostile: boolean, tick: number) => ({
    id, kind: 'orb' as const, hostile, x: tick * 10, y: 0, vx: 300, vy: 0, radius: 5, z: 0, owner: hostile ? 50 : 1
  });
  let last: Snapshot | null = null;
  for (let tick = 10; tick <= 40; tick += 2) {
    t.push({ ...blank(tick), projectiles: [shot(1, true, tick), shot(2, false, tick)] }, [1], () => false);
    last = t.build({ render: tick - 3, present: tick, impact: tick + 3 }, [1], none);
  }
  assert.ok(last);
  assert.ok(Math.abs((last.projectiles.find((p) => p.id === 1)?.x ?? 0) - 430) < 1);
  assert.ok(Math.abs((last.projectiles.find((p) => p.id === 2)?.x ?? 0) - 400) < 1);
});

test('couch: the edge of a shared screen is predicted, so player 1 does not shake against it', () => {
  const setup = (id: number, classId: ClassId) => ({ id, name: 'x', classId, ranks: {}, screen: 1 });
  const world = new World({ seed: 7, night: 1, solo: true, players: [setup(1, 'bat'), setup(2, 'hen')] });
  const predictor = new Predictor('bat');
  let held = 0;
  let last: { x: number; y: number } | null = null;
  for (let seq = 1; seq < 900; seq += 1) {
    for (const p of world.players) p.hp = p.stats.maxHp;
    const input: PlayerInput = { ...emptyInput(), seq, mx: -1, ax: -900, dash: seq % 150 === 0 };
    predictor.step(world.level, input);
    // The friend walks away, then stands still.
    world.setInput(2, { ...emptyInput(), seq, mx: seq < 500 ? 1 : 0 });
    world.setInput(1, input);
    world.step();
    const [me, mate] = structuredClone(world.snapshot([]).players);
    predictor.mates = [mate];
    predictor.correct(world.level, { ...me, ack: seq }, world.paused);
    if (Math.abs(me.x - mate.x) > TETHER_X - 1) held += 1;
    const shown = { ...me };
    predictor.apply(shown, 1, seq, 0, 0);
    if (last && seq > 500) assert.ok(Math.hypot(shown.x - last.x, shown.y - last.y) < 12, `jerked at ${seq}`);
    last = { x: shown.x, y: shown.y };
  }
  assert.ok(held > 200, `only held for ${held} ticks`);
  assert.ok(predictor.error.worst < 3.5, String(predictor.error.worst));
});

/** One browser with two players and, if asked, a friend on another computer, over a real Room and a slow wire. */
function couchOnline(together: boolean, delay: number, ticks: number) {
  const room = new Room({ code: 'TEST', solo: false, makeSeed: () => 7, makeToken: () => String(Math.random()) });
  const down: Array<{ at: number; m: ServerMessage }> = [];
  let now = 0;
  const hello = (name: string) => ({ type: 'hello' as const, protocol: 0, name, room: null, profile: emptyProfile(), token: null });
  const quiet = { send: () => {} };
  const join = (link: Parameters<Room['join']>[0], name: string): number => {
    const r = room.join(link, hello(name));
    assert.ok(r.ok);
    return r.playerId;
  };
  const me = join({ send: (m) => down.push({ at: now + delay, m: structuredClone(m) }) }, 'A');
  room.receive(me, { type: 'couch', message: hello('B') }, 0);
  const guest = room.screenOf(me)[1];
  const friend = join(quiet, 'C');
  room.receive(me, { type: 'set-together', together }, 0);
  room.receive(friend, { type: 'ready', ready: true }, 0);
  room.receive(me, { type: 'start' }, 0);
  const { world } = room;
  assert.ok(world);
  const ids = [me, guest];
  const predictors = ids.map((id) => new Predictor(world.player(id)?.classId));
  const up: Array<{ at: number; raw: unknown }> = [];
  let level: LevelData | null = null;
  let newest: Snapshot | null = null;
  let jerk = 0;
  let edge = 0;
  const last: Array<{ x: number; y: number } | null> = [null, null];
  for (now = 1; now < ticks; now += 1) {
    for (const p of world.players) p.hp = p.stats.maxHp;
    while (up.length > 0 && up[0].at <= now) room.receive(me, up.shift()?.raw, now * 16.7);
    const out = Math.floor(now / 200) % 2 ? 1 : -1;
    room.receive(friend, { type: 'input', input: { ...emptyInput(), seq: now, mx: together ? out : 0.4 * out } }, now * 16.7);
    room.tick(now * 16.7);
    while (down.length > 0 && down[0].at <= now) {
      const m = down.shift()?.m;
      if (m?.type === 'level') level = m.level;
      if (m?.type !== 'snapshot' || !level) continue;
      newest = m.snapshot;
      for (let i = 0; i < 2; i += 1) {
        const snap = newest.players.find((p) => p.id === ids[i]);
        if (snap) predictors[i].correct(level, snap, false);
      }
    }
    for (let i = 0; i < 2; i += 1) {
      const input: PlayerInput = { ...emptyInput(), seq: now, mx: (i ? together ? 0 : 1 : -1) * out, my: Math.sin(now / 40) * 0.3 };
      const raw = { type: 'input', input };
      up.push({ at: now + delay, raw: i ? { type: 'couch', message: raw } : raw });
      const others = newest?.players.filter((p) => p.id !== ids[i] && (together || ids.includes(p.id))) ?? [];
      predictors[i].mates = others.map((p) => predictors[ids.indexOf(p.id)]?.position ?? p);
      predictors[i].step(level, input);
      predictors[i].settle(16.7);
      const snap = newest?.players.find((p) => p.id === ids[i]);
      if (!snap) continue;
      const shown = { ...snap };
      predictors[i].apply(shown, 1, now, 0, 0);
      const was = last[i];
      if (was && now > 60) jerk = Math.max(jerk, Math.hypot(shown.x - was.x, shown.y - was.y));
      last[i] = { x: shown.x, y: shown.y };
    }
    const [a, b] = [me, together ? friend : guest].map((id) => world.player(id));
    if (a && b && Math.abs(a.x - b.x) > TETHER_X - 1) edge += 1;
  }
  return { predictors, jerk, edge };
}

test('couch online: both players here are predicted through 100 ms, even against the edge of the screen', () => {
  const { predictors, jerk, edge } = couchOnline(false, 3, 1500);
  for (const p of predictors) report('couch online', p);
  assert.ok(edge > 60, `at the edge for ${edge} ticks`);
  for (const p of predictors) assert.ok(p.error.count > 500 && p.error.sum / p.error.count < 0.5, String(p.error.sum / p.error.count));
  assert.ok(jerk < 6, `jerk ${jerk}`);
});

test('stay together online: a friend\'s delay is felt at the edge as give, not as jolts', () => {
  const { predictors, jerk, edge } = couchOnline(true, 3, 1500);
  assert.ok(edge > 60, `at the edge for ${edge} ticks`);
  for (const p of predictors) report('together', p);
  assert.ok(jerk < 6, `jerk ${jerk}`);
});
