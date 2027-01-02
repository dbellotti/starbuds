import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Rng, TETHER_X, TETHER_Y, emptyInput, emptyProfile, tether } from '@starbuds/shared';
import type { ClientMessage, Profile, RoomState, ServerMessage, Snapshot } from '@starbuds/shared';

import { queueDraft } from '../src/drafts';
import { InputQueue, Room, cleanName, cleanProfile, parseClientMessage } from '../src/index';
import type { RoomLink } from '../src/index';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

/** A client that keeps clones, as a real wire would. */
class FakeClient implements RoomLink {
  log: ServerMessage[] = [];
  slow = false;
  wasReplaced = false;
  id = 0;
  token = '';
  seq = 0;

  constructor(readonly room: Room, readonly name: string, profile: Partial<Profile> = {}, token: string | null = null) {
    const hello = parseClientMessage({
      type: 'hello', protocol: 1, name, room: null, profile: { ...emptyProfile(), ...profile }, token
    });
    assert.ok(hello?.type === 'hello');
    const result = room.join(this, hello);
    if (!result.ok) throw new Error(result.code);
    this.id = result.playerId;
    this.token = this.last('welcome').token;
  }

  send(message: ServerMessage): void {
    this.log.push(structuredClone(message));
  }
  ready(): boolean {
    return !this.slow;
  }
  replaced(): void {
    this.wasReplaced = true;
  }
  all<T extends ServerMessage['type']>(type: T): Array<Of<T>> {
    return this.log.filter((m): m is Of<T> => m.type === type);
  }
  last<T extends ServerMessage['type']>(type: T): Of<T> {
    const m = this.all(type).pop();
    assert.ok(m, `${this.name} never received ${type}`);
    return m;
  }
  get state(): RoomState {
    const m = this.log.filter((x): x is Of<'room'> | Of<'welcome'> => x.type === 'room' || x.type === 'welcome').pop();
    assert.ok(m);
    return m.room;
  }
  get snap(): Snapshot {
    return this.last('snapshot').snapshot;
  }
  say(message: ClientMessage, now = clock): void {
    this.room.receive(this.id, structuredClone(message), now);
  }
  /** As the second player at this computer. */
  couch(message: Extract<ClientMessage, { type: 'couch' }>['message'], now = clock): void {
    this.say({ type: 'couch', message }, now);
  }
  sit(name: string, profile: Partial<Profile> = {}): number {
    this.couch({ type: 'hello', protocol: 1, name, room: null, profile: { ...emptyProfile(), ...profile }, token: null });
    const { message } = this.last('couch');
    assert.ok(message.type === 'welcome', message.type);
    return message.playerId;
  }
  moveGuest(mx: number, my = 0): void {
    this.couch({ type: 'input', input: { ...emptyInput(), seq: this.seq, mx, my } });
  }
  move(mx: number, my = 0): void {
    this.seq += 1;
    this.say({ type: 'input', input: { ...emptyInput(), seq: this.seq, mx, my } });
  }
}

let clock = 1000;
let tokens = 0;
const makeRoom = (solo = false): Room =>
  new Room({ code: 'TEST', solo, makeSeed: () => 42, makeToken: () => `token-${(tokens += 1)}` });
const run = (room: Room, ticks: number, each?: () => void): void => {
  for (let i = 0; i < ticks; i += 1) {
    clock += 1000 / 30;
    each?.();
    room.tick(clock);
  }
};
function party(names: string[], profile: Partial<Profile> = {}): { room: Room; crew: FakeClient[] } {
  const room = makeRoom();
  const crew = names.map((n) => new FakeClient(room, n, profile));
  for (const c of crew.slice(1)) c.say({ type: 'ready', ready: true });
  crew[0].say({ type: 'start' });
  return { room, crew };
}

test('lobby: classes, duplicates, ready gate, host-only start and night limit', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A', { nightUnlocked: 3 });
  const b = new FakeClient(room, 'B', { nightUnlocked: 5 });
  assert.notEqual(a.state.players[0].classId, a.state.players[1].classId);
  b.say({ type: 'pick-class', classId: 'bat' });
  a.say({ type: 'pick-class', classId: 'bat' });
  assert.deepEqual(a.state.players.map((p) => p.classId), ['bat', 'bat']);
  b.say({ type: 'set-night', night: 5 });
  assert.equal(a.state.night, 1);
  a.say({ type: 'set-night', night: 5 });
  assert.equal(b.state.night, 3);
  b.say({ type: 'start' });
  a.say({ type: 'start' });
  assert.equal(a.state.phase, 'lobby');
  assert.match(a.last('error').message, /Waiting for B/);
  b.say({ type: 'ready', ready: true });
  a.say({ type: 'start' });
  assert.ok(room.world);
  assert.equal(b.state.phase, 'playing');
  assert.equal(room.world.night, 3);
  run(room, 2);
  assert.ok(a.log.findIndex((m) => m.type === 'level') < a.log.findIndex((m) => m.type === 'snapshot'));
});

test('a fifth player is refused; a seat lost in the lobby makes way', () => {
  const room = makeRoom();
  const crew = ['A', 'B', 'C', 'D'].map((n) => new FakeClient(room, n));
  assert.throws(() => new FakeClient(room, 'E'), /full/);
  room.disconnect(crew[2].id, crew[2], false, clock);
  assert.equal(new FakeClient(room, 'E').state.players.length, 4);
});

test('snapshots show movement every time and never alias the sim', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  run(room, 60, () => a.move(1));
  const xs = b.all('snapshot').map((m) => m.snapshot.players.find((p) => p.id === a.id)?.x ?? 0);
  assert.equal(xs.length, 30);
  for (let i = 12; i < 20; i += 1) assert.ok(xs[i] > xs[i - 1] + 5, `frame ${i} did not move`);
  assert.notEqual(a.snap.stage, room.world?.stage);
  assert.equal(a.snap.players.find((p) => p.id === a.id)?.ack, a.seq);
});

test('every event reaches every client exactly once, even one that skips snapshots', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  let n = 0;
  run(room, 90, () => {
    b.slow = n > 20 && n < 60;
    n += 1;
    room.world?.emit({ type: 'boss-phase', phase: n });
  });
  for (const c of [a, b]) {
    const seen = c.all('snapshot').flatMap((m) => m.snapshot.events).flatMap((e) => (e.type === 'boss-phase' ? [e.phase] : []));
    assert.deepEqual(seen, Array.from({ length: 90 }, (_, i) => i + 1), c.name);
  }
  assert.ok(b.all('snapshot').length < a.all('snapshot').length);
});

test('a stalled client keeps a bounded backlog and all important events', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  b.slow = true;
  run(room, 200, () => {
    for (let i = 0; i < 20; i += 1) room.world?.fx('slam', 0, 0);
    room.world?.emit({ type: 'shard-done', index: 1 });
  });
  b.slow = false;
  run(room, 2);
  const { events } = b.snap;
  assert.ok(events.length < 1800, String(events.length));
  assert.ok(events.filter((e) => e.type === 'shard-done').length >= 200);
  assert.ok(a);
});

test('level is resent when it changes', () => {
  const { room, crew: [a] } = party(['A']);
  run(room, 4);
  room.world?.loadStage(1);
  run(room, 4);
  assert.deepEqual(a.all('level').map((m) => m.level.stage), [0, 1]);
});

test('drafts: sent when they appear, cleared when picked; pause works in solo only', () => {
  const room = makeRoom(true);
  const a = new FakeClient(room, 'A', { ranks: { headstart: 1, reroll: 1 } });
  a.say({ type: 'start' });
  run(room, 3);
  const { draft } = a.last('draft');
  assert.ok(draft);
  assert.equal(a.snap.paused, true);
  a.say({ type: 'draft-pick', draftId: draft.id + 1, index: 0 });
  a.say({ type: 'draft-pick', draftId: draft.id, index: 77 });
  assert.ok(a.last('draft').draft);
  a.say({ type: 'draft-pick', draftId: draft.id, index: 1 });
  assert.equal(a.last('draft').draft, null);
  run(room, 2);
  assert.equal(a.snap.paused, false);
  assert.equal(a.state.players[0].build[0], draft.cards[1].id);
  a.say({ type: 'pause', paused: true });
  run(room, 1);
  assert.equal(a.snap.paused, true);
  const online = party(['B']);
  online.crew[0].say({ type: 'pause', paused: true });
  run(online.room, 2);
  assert.equal(online.crew[0].snap.paused, false);
});

test('reconnect by token within 60 s keeps the hero; after that the seat is gone', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  run(room, 40, () => b.move(1));
  const x = room.world?.player(b.id)?.x;
  room.disconnect(b.id, b, false, clock);
  assert.equal(a.state.players.find((p) => p.id === b.id)?.connected, false);
  run(room, 30);
  const back = new FakeClient(room, 'B', {}, b.token);
  assert.equal(back.id, b.id);
  assert.equal(back.state.phase, 'playing');
  back.move(1); // sequence numbers restart at 1 and must still be accepted
  run(room, 2);
  assert.ok(back.last('level'));
  assert.ok(Math.abs((back.snap.players.find((p) => p.id === b.id)?.x ?? 0) - (x ?? 0)) < 20);
  assert.equal(back.snap.players.find((p) => p.id === b.id)?.ack, 1);
  room.disconnect(back.id, back, false, clock);
  room.sweep(clock + 59_000);
  assert.ok(room.world?.player(b.id));
  room.sweep(clock + 61_000);
  assert.equal(room.world?.player(b.id), undefined);
  assert.equal(new FakeClient(room, 'B', {}, b.token).state.phase, 'lobby');
});

test('a second connection with the same token replaces the first', () => {
  const { room, crew: [a] } = party(['A']);
  const again = new FakeClient(room, 'A', {}, a.token);
  assert.equal(again.id, a.id);
  assert.ok(a.wasReplaced);
  room.disconnect(a.id, a, true, clock); // the old socket closing must not cost the seat
  assert.equal(room.connected, 1);
});

test('host migrates, the run freezes with nobody watching, and empty rooms report empty', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  room.disconnect(a.id, a, true, clock);
  assert.equal(b.state.players.length, 1);
  assert.ok(b.state.players[0].isHost);
  run(room, 4);
  room.disconnect(b.id, b, false, clock);
  assert.equal(room.active, false);
  const { tick } = room.world ?? { tick: -1 };
  run(room, 10);
  assert.equal(room.world?.tick, tick);
  assert.equal(room.empty, false);
  room.sweep(clock + 61_000);
  assert.ok(room.empty);
  assert.equal(room.world, null);
});

const hostOf = (c: FakeClient): string | undefined => c.state.players.find((p) => p.isHost)?.name;

test('the host sends the invite from their phone, drops out, and is still the host', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  room.disconnect(a.id, a, false, clock);
  room.sweep(clock + 120_000);
  assert.equal(room.empty, false, 'the invite must outlast a chat about it');
  room.sweep(clock + 11 * 60_000);
  assert.ok(room.empty);
});

test('a friend who arrives while the host is away does not become host', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  room.disconnect(a.id, a, false, clock);
  room.sweep(clock + 5_000);
  const b = new FakeClient(room, 'B');
  assert.equal(hostOf(b), 'A');
  // Gone too long: somebody present has to be able to start.
  room.sweep(clock + 61_000);
  assert.equal(hostOf(b), 'B');
  // And it is theirs again the moment they are back.
  const back = new FakeClient(room, 'A', {}, a.token);
  assert.equal(hostOf(back), 'A');
  assert.equal(hostOf(b), 'A');
  // Leaving on purpose hands it over for good, whatever token turns up later.
  room.disconnect(back.id, back, true, clock);
  assert.equal(hostOf(b), 'B');
  new FakeClient(room, 'A', {}, a.token);
  assert.equal(hostOf(b), 'B');
});

test('mid-run a present friend is host at once, and gives it back', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  room.disconnect(a.id, a, false, clock);
  assert.equal(hostOf(b), 'B');
  new FakeClient(room, 'A', {}, a.token);
  assert.equal(hostOf(b), 'A');
});

test('drop-in: a newcomer picks a class in their own lobby, then lands beside a team mate at a fair level', () => {
  const { room, crew: [a] } = party(['A']);
  run(room, 90, () => a.move(1, 0.3));
  const host = room.world?.player(a.id);
  assert.ok(host);
  host.level = 7;
  const c = new FakeClient(room, 'C');
  assert.equal(c.state.phase, 'lobby');
  assert.equal(a.state.phase, 'playing');
  c.say({ type: 'pick-class', classId: 'snake' });
  run(room, 4);
  assert.equal(c.all('snapshot').length, 0);
  c.say({ type: 'ready', ready: true });
  assert.equal(c.state.phase, 'playing');
  run(room, 4);
  const p = room.world?.player(c.id);
  assert.ok(p && p.classId === 'snake');
  assert.equal(p.level, 7);
  assert.ok(Math.hypot(p.x - host.x, p.y - host.y) < 40);
  assert.ok(c.last('draft').draft);
  assert.ok(c.last('level'));
});

test('victory pays out, unlocks the next night, and each player leaves the summary alone', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  run(room, 4);
  const { world } = room;
  assert.ok(world);
  for (const p of world.players) p.totals.stardust = 100;
  world.outcome = 'victory';
  run(room, 100);
  assert.equal(a.state.phase, 'summary');
  assert.equal(a.state.summary?.victory, true);
  const { profile } = a.last('profile');
  assert.deepEqual([profile.stardust, profile.nightUnlocked, profile.runs, profile.wins], [100, 2, 1, 1]);
  a.say({ type: 'buy-meta', id: 'grain' });
  assert.equal(a.last('profile').profile.stardust, 60);
  assert.equal(a.last('profile').profile.ranks.grain, 1);
  a.say({ type: 'buy-meta', id: 'wind' });
  assert.equal(a.last('profile').profile.ranks.wind, undefined);
  a.say({ type: 'back-to-lobby' });
  assert.equal(a.state.phase, 'lobby');
  assert.equal(b.state.phase, 'summary');
  b.say({ type: 'ready', ready: true });
  a.say({ type: 'start' });
  assert.equal(b.state.phase, 'playing');
});

test('abandon: a guest leaves alone, the host ends it for all, solo gets a summary', () => {
  const { room, crew: [a, b, c] } = party(['A', 'B', 'C']);
  run(room, 4);
  b.say({ type: 'abandon' });
  assert.equal(b.state.phase, 'lobby');
  assert.equal(a.state.phase, 'playing');
  a.say({ type: 'abandon' });
  assert.equal(a.state.phase, 'summary');
  assert.equal(a.state.summary?.victory, false);
  assert.deepEqual([a, c].map((s) => s.state.summary?.abandoned), [true, true]);
  assert.equal(room.world, null);
});

test('hostile input: a fuzzed client cannot crash the room, poison the sim or flood it', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  const r = new Rng(8);
  const types = ['hello', 'input', 'pick-class', 'ready', 'set-night', 'start', 'draft-pick', 'draft-reroll',
    'ping-world', 'buy-meta', 'back-to-lobby', 'pause', 'latency', 'view', 'nope', '__proto__'];
  const values: unknown[] = [NaN, Infinity, -1, 1e300, 0.5, null, undefined, '', 'x'.repeat(5000), '__proto__',
    'constructor', {}, [], [[]], true, { seq: NaN }, { seq: 5, mx: NaN, my: Infinity, ax: 'a', ay: -1e308, dash: 'yes' },
    { seq: 1e9, mx: 1e9, my: -1e9 }, { ranks: { grain: 1e9, constructor: 5 } }];
  for (let i = 0; i < 6000; i += 1) {
    const m: Record<string, unknown> = { type: r.pick(types) };
    for (const k of ['input', 'classId', 'ready', 'night', 'draftId', 'index', 'x', 'y', 'id', 'paused', 'time',
      'profile', 'name', 'token', 'room', 'aspect']) if (r.chance(0.5)) m[k] = r.pick(values);
    room.receive(b.id, r.chance(0.05) ? r.pick(values) : m, clock);
    if (i % 5 === 0) run(room, 1, () => room.world?.players.forEach((p) => (p.hp = p.stats.maxHp)));
  }
  assert.ok(room.world);
  for (const p of room.world.players) assert.ok(Number.isFinite(p.x + p.y + p.vx + p.vy + p.aim + p.hp), p.name);
  assert.equal(a.state.phase, 'playing');
  const before = b.all('latency').length;
  for (let i = 0; i < 5000; i += 1) b.say({ type: 'latency', time: i });
  assert.ok(b.all('latency').length - before < 60);
});

test('names and profiles are sanitised', () => {
  assert.equal(cleanName('  a\u0000\u202eb \n c  '), 'ab c');
  assert.equal(cleanName('\u{1F414}'.repeat(40)), '\u{1F414}'.repeat(16));
  assert.equal(cleanName({}), 'Critter');
  const p = cleanProfile(JSON.parse(
    '{"stardust":1e99,"nightUnlocked":40,"runs":-3,"wins":9,"ranks":{"grain":99,"__proto__":{"x":1},"zzz":2},"bestByClass":{"hen":1e99}}'
  ));
  assert.deepEqual(p, {
    version: 1, stardust: 1000000, ranks: { grain: 5 }, nightUnlocked: 5, runs: 0, wins: 0, bestByClass: { hen: 1000000 }
  });
});

test('input queue: jitter is absorbed, taps survive trimming, silence stops the feet', () => {
  const q = new InputQueue();
  const at = (seq: number, dash = false) => ({ ...emptyInput(), seq, mx: 1, dash });
  q.push(at(1));
  q.push(at(2));
  q.push(at(2));
  q.push(at(3));
  assert.deepEqual([q.next().seq, q.next().seq, q.next().seq, q.next().seq], [1, 2, 3, 3]);
  let taps = 0;
  let seq = 3;
  q.push(at((seq += 1)));
  q.push(at((seq += 1)));
  q.push(at((seq += 1)));
  for (let i = 0; i < 200; i += 1) {
    q.push(at((seq += 1), i % 10 === 0));
    if (q.next().dash) taps += 1;
  }
  assert.equal(taps, 20);
  assert.ok(seq - q.next().seq <= 1);
  for (let i = 0; i < 20; i += 1) q.next();
  assert.equal(q.next().mx, 0);
});

test('when the last runner abandons, the run is gone and the host starts a fresh one', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  const c = new FakeClient(room, 'C');
  run(room, 30);
  // A hosts and leaves for good, then B leaves the run: only C, still in the lobby, may be host by then.
  room.disconnect(b.id, b, false, clock);
  room.disconnect(a.id, a, true, clock);
  const back = new FakeClient(room, 'B', {}, b.token);
  if (back.state.players.find((p) => p.id === back.id)?.isHost) {
    room.disconnect(back.id, back, false, clock);
    const again = new FakeClient(room, 'B', {}, b.token);
    again.say({ type: 'abandon' });
  } else back.say({ type: 'abandon' });
  assert.equal(room.world, null);
  const host = [back, c].find((x) => room['hostId'] === x.id);
  assert.ok(host);
});

test('a replaced tab can no longer act for the seat', () => {
  const { room, crew: [a] } = party(['A']);
  const fresh = new FakeClient(room, 'A', {}, a.token);
  room.receive(a.id, { type: 'abandon' }, clock, a);
  assert.ok(room.world, 'the old tab ended the run');
  room.receive(fresh.id, { type: 'abandon' }, clock, fresh);
  assert.equal(room.world, null);
});

test('a player whose line dropped does not hold the others at the rift', () => {
  const { room, crew: [a, b] } = party(['A', 'B']);
  const w = room.world;
  assert.ok(w);
  w.stage.phase = 'cleared';
  w.stage.rift = { x: w.level.bossArena.x, y: w.level.bossArena.y, progress: 0 };
  room.disconnect(b.id, b, false, clock);
  const hero = w.player(a.id);
  assert.ok(hero);
  Object.assign(hero, w.stage.rift);
  run(room, 90);
  assert.equal(room.world?.stage.index, 1);
});

test('couch: two in a solo room: it pauses for either draft, and nobody walks off the shared screen', () => {
  const room = makeRoom(true);
  const a = new FakeClient(room, 'A');
  a.sit('B');
  a.say({ type: 'start' }); // no ready button on a couch
  const w = room.world;
  assert.ok(w);
  assert.ok(w.solo && !w.alone);
  assert.equal(w.player(a.id)?.winds, 0, 'a friend is there to pick you up');
  for (let i = 0; i < 1500; i += 1) {
    a.moveGuest(1, 1);
    a.move(-1, -1);
    for (const p of w.players) {
      p.hp = p.stats.maxHp;
      const d = w.drafts.get(p.id);
      if (d) w.pickDraft(p.id, d.id, 0);
    }
    room.tick(clock + i * 16);
  }
  const [p, q] = w.players;
  assert.ok(Math.abs(p.x - q.x) <= TETHER_X + 0.01 && Math.abs(p.y - q.y) <= TETHER_Y + 0.01, `${p.x - q.x} ${p.y - q.y}`);
  assert.ok(Math.abs(p.x - q.x) > TETHER_X * 0.8 || Math.abs(p.y - q.y) > TETHER_Y * 0.8, 'they were free to spread out');
  // The dead do not hold anybody.
  q.status = 'dead';
  const before = Math.hypot(p.x - q.x, p.y - q.y);
  for (let i = 0; i < 90; i += 1) {
    p.hp = p.stats.maxHp;
    const d = w.drafts.get(p.id);
    if (d) w.pickDraft(p.id, d.id, 0);
    a.move(-1, -1);
    room.tick(clock + 30_000 + i * 16);
  }
  assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= before);
});

test('couch: four at one computer each steer, draft and leave for themselves', () => {
  const room = makeRoom(true);
  const a = new FakeClient(room, 'A');
  const ids = ['B', 'C', 'D'].map((n) => a.sit(n));
  assert.equal(new Set([a.id, ...ids]).size, 4);
  assert.equal(new Set(a.state.players.map((p) => p.classId)).size, 4, 'an animal each to begin with');
  assert.throws(() => a.sit('E'), /error/);
  assert.equal(a.last('couch').id, 0, 'nobody who is here is meant');
  // Whoever leaves takes nobody along, and their seat is free again.
  a.say({ type: 'couch', id: ids[1], message: null });
  assert.deepEqual(a.state.players.map((p) => p.name), ['A', 'B', 'D']);
  ids[1] = a.sit('E');
  a.say({ type: 'couch', id: ids[2], message: { type: 'pick-class', classId: 'hen' } });
  assert.equal(a.state.players.find((p) => p.id === ids[2])?.classId, 'hen');
  a.say({ type: 'start' });
  const w = room.world;
  assert.ok(w);
  assert.equal(w.players.length, 4);
  const steer: Record<number, [number, number]> = { [ids[0]]: [1, 0], [ids[1]]: [0, 1], [ids[2]]: [0, -1] };
  const from = new Map(w.players.map((p) => [p.id, { x: p.x, y: p.y }]));
  for (let i = 1; i <= 40; i += 1) {
    for (const p of w.players) p.hp = p.stats.maxHp;
    for (const id of ids) a.say({ type: 'couch', id, message: { type: 'input', input: { ...emptyInput(), seq: i, mx: steer[id][0], my: steer[id][1] } } }, clock + i * 16);
    a.move(-1);
    room.tick(clock + i * 16);
  }
  const moved = (id: number): { x: number; y: number } => {
    const p = w.player(id);
    const was = from.get(id);
    assert.ok(p && was);
    return { x: p.x - was.x, y: p.y - was.y };
  };
  assert.ok(moved(a.id).x < -20 && moved(ids[0]).x > 20 && moved(ids[1]).y > 20 && moved(ids[2]).y < -20);
  // Somebody who is not theirs to speak for.
  a.say({ type: 'couch', id: 99, message: { type: 'input', input: { ...emptyInput(), seq: 99, mx: 1 } } });
  assert.equal(w.players.length, 4);
});

test('couch online: cards stop the night only while nobody is elsewhere', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  a.sit('B');
  a.say({ type: 'start' });
  const w = room.world;
  assert.ok(w);
  room.tick(clock);
  assert.equal(w.paused, false);
  queueDraft(w, w.players[0], 'mutation');
  room.tick(clock);
  assert.ok(w.paused);
  const { time } = w;
  for (let i = 0; i < 60; i += 1) room.tick(clock + i * 16);
  assert.equal(w.time, time);
  a.say({ type: 'pause', paused: true });
  const friend = new FakeClient(room, 'C');
  room.tick(clock);
  assert.equal(w.paused, false, 'a friend elsewhere does not wait for cards, or for a menu');
  assert.ok(w.time > time);
  room.disconnect(friend.id, friend, true, clock);
  room.tick(clock);
  assert.ok(w.paused);
});

test('tether: only the one who moves is held, and nobody already too far is pulled', () => {
  const { room } = party(['A']);
  const level = room.world?.level;
  assert.ok(level);
  const { x, y } = level.spawn;
  const mover = { x: x + 5, y };
  tether(level, mover, { x, y }, { x: x + 5 - TETHER_X - 3, y });
  assert.ok(Math.abs(mover.x - (x + 2)) < 1e-9);
  const far = { x, y };
  tether(level, far, { x, y }, { x: x - TETHER_X - 200, y });
  assert.equal(far.x, x);
  const inward = { x: x - 4, y };
  tether(level, inward, { x, y }, { x: x - TETHER_X - 200, y });
  assert.equal(inward.x, x - 4);
});

test('couch: each player spends and earns their own stardust', () => {
  const room = makeRoom(true);
  const a = new FakeClient(room, 'A');
  a.sit('B', { stardust: 100 });
  const theirs = (): Profile => {
    const m = a.all('couch').map((c) => c.message).filter((x) => x.type === 'profile').pop();
    assert.ok(m?.type === 'profile');
    return m.profile;
  };
  a.couch({ type: 'buy-meta', id: 'grain' });
  a.say({ type: 'buy-meta', id: 'grain' });
  assert.equal(theirs().stardust, 60);
  assert.equal(theirs().ranks.grain, 1);
  assert.equal(a.all('profile').length, 0, 'the host had nothing to spend');
  a.say({ type: 'start' });
  a.say({ type: 'abandon' });
  assert.equal(a.last('profile').profile.runs, 1);
  assert.equal(theirs().runs, 1);
});

test('couch online: two at one computer play with a friend elsewhere, tied to each other and not to a friend who roams', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  a.say({ type: 'set-together', together: false });
  const c = new FakeClient(room, 'C');
  const guest = c.sit('D');
  assert.deepEqual(a.state.players.map((p) => p.couch), [0, 0, c.id]);
  assert.deepEqual(room.screenOf(c.id), [c.id, guest]);
  a.say({ type: 'start' });
  assert.equal(a.state.phase, 'lobby');
  assert.match(a.last('error').message, /Waiting for C/);
  c.couch({ type: 'start' });
  c.couch({ type: 'ready', ready: true });
  assert.equal(c.state.players[2].ready, false, 'ready with their host, not by themselves');
  c.say({ type: 'ready', ready: true });
  a.say({ type: 'start' });
  assert.equal(room.world?.players.length, 3);
  const w = room.world;
  assert.ok(w);
  run(room, 700, () => {
    for (const p of w.players) p.hp = p.stats.maxHp;
    a.move(1);
    c.moveGuest(0, 1);
    c.move(-1);
  });
  const [pa, pc, pd] = [a.id, c.id, guest].map((id) => w.player(id));
  assert.ok(pa && pc && pd);
  assert.ok(Math.abs(pc.x - pd.x) <= TETHER_X + 0.01);
  assert.ok(Math.abs(pa.x - pc.x) > TETHER_X * 1.3, `the friend roams: ${pa.x - pc.x}`);
  assert.equal(c.all('snapshot').length, a.all('snapshot').length, 'one picture per screen, not per player');
  // Leaving takes both; the friend plays on.
  c.say({ type: 'abandon' });
  assert.deepEqual(w.players.map((p) => p.id), [a.id]);
  assert.equal(c.state.phase, 'lobby');
  // Back in together.
  c.say({ type: 'ready', ready: true });
  assert.equal(w.players.length, 3);
});

test('couch online: a dropped line takes both and brings both back; hosting never falls to a guest', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  const guest = a.sit('B');
  const c = new FakeClient(room, 'C');
  c.say({ type: 'ready', ready: true });
  a.say({ type: 'start' });
  run(room, 10);
  room.disconnect(a.id, a, false, clock);
  assert.equal(c.state.players.find((p) => p.isHost)?.id, c.id);
  assert.deepEqual(c.state.players.map((p) => p.connected), [false, false, true]);
  const back = new FakeClient(room, 'A', {}, a.token);
  assert.equal(back.id, a.id);
  const { message } = back.last('couch');
  assert.ok(message.type === 'welcome' && message.playerId === guest && message.room.phase === 'playing');
  assert.equal(room.world?.players.length, 3);
  // Gone for good: both seats go.
  room.disconnect(back.id, back, true, clock);
  assert.deepEqual(c.state.players.map((p) => p.id), [c.id]);
});

test('couch online: a full room says so, a removed guest frees the seat, and one screen can take every seat', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  const others = ['B', 'C', 'D'].map((n) => new FakeClient(room, n));
  a.couch({ type: 'hello', protocol: 1, name: 'E', room: null, profile: emptyProfile(), token: null });
  const { message } = a.last('couch');
  assert.ok(message.type === 'error' && message.code === 'full');
  room.disconnect(others[0].id, others[0], true, clock);
  a.sit('E');
  a.couch({ type: 'hello', protocol: 1, name: 'F', room: null, profile: emptyProfile(), token: null });
  assert.equal(a.state.players.length, 4);
  assert.ok(a.last('couch').message.type === 'error', 'there is no fifth');
  a.couch(null);
  assert.equal(a.state.players.length, 3);
  assert.equal(parseClientMessage({ type: 'couch', message: { type: 'couch', message: null } }), null);
});

test('stay together: everybody shares one view unless the host lets them roam, and nobody waits for a dead line', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  const b = new FakeClient(room, 'B');
  assert.equal(b.state.together, true, 'the default online');
  assert.equal(new FakeClient(makeRoom(true), 'S').state.together, false, 'means nothing alone');
  b.say({ type: 'set-together', together: false });
  assert.equal(a.state.together, true, 'only the host decides');
  a.say({ type: 'set-together', together: false });
  assert.equal(b.state.together, false);
  assert.deepEqual(room.screenOf(b.id), [b.id]);
  a.say({ type: 'set-together', together: true });
  assert.deepEqual(room.screenOf(b.id), [b.id, a.id]);
  b.say({ type: 'ready', ready: true });
  a.say({ type: 'start' });
  const w = room.world;
  assert.ok(w);
  const apart = (): number => Math.abs(w.players[0].x - w.players[1].x);
  const alive = (): void => {
    for (const p of w.players) p.hp = p.stats.maxHp;
  };
  run(room, 500, () => {
    alive();
    a.move(1);
    b.move(-1);
  });
  assert.ok(apart() <= TETHER_X + 0.01 && apart() > TETHER_X * 0.8, String(apart()));
  room.disconnect(b.id, b, false, clock);
  run(room, 200, () => {
    alive();
    a.move(1);
  });
  assert.ok(apart() > TETHER_X + 200, String(apart()));
});

test('how a screen is held reaches the run, whenever it is said, and outlives the run', () => {
  const room = makeRoom();
  const a = new FakeClient(room, 'A');
  a.say({ type: 'view', aspect: 0.7 });
  a.say({ type: 'start' });
  assert.equal(room.world?.player(a.id)?.aspect, 0.7);
  assert.ok(room.tallnessOf(a.id) > 1.8);
  a.say({ type: 'view', aspect: 1.5 });
  assert.equal(room.world?.player(a.id)?.aspect, 1.5);
  assert.equal(room.tallnessOf(a.id), 1);
  a.say({ type: 'view', aspect: 0 });
  assert.equal(room.world?.player(a.id)?.aspect, 0.4, 'nobody sees a mile of forest');
  a.say({ type: 'abandon' });
  a.say({ type: 'back-to-lobby' });
  a.say({ type: 'start' });
  assert.equal(room.world?.player(a.id)?.aspect, 0.4);
});
