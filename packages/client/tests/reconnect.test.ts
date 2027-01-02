import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SnapshotEncoder, emptyInput, emptyProfile } from '@starbuds/shared';
import type { ServerMessage } from '@starbuds/shared';
import { Room } from '@starbuds/sim';

import { GameClient } from '../src/net/client';

/** A socket to a real Room. `stalled` holds back snapshots only, as a line that still answers now and then does. */
class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  static room: Room;
  readyState = 1;
  binaryType = '';
  stalled = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string | ArrayBuffer }) => void) | null = null;
  private playerId = 0;
  private readonly encoder = new SnapshotEncoder();
  private readonly link = {
    send: (m: ServerMessage): void => {
      if (this.readyState !== 1) return;
      if (m.type !== 'snapshot') this.onmessage?.({ data: JSON.stringify(m) });
      else if (!this.stalled) this.onmessage?.({ data: this.encoder.encode(m.snapshot).buffer });
    }
  };

  constructor() {
    FakeSocket.all.push(this);
  }
  send(raw: string): void {
    const m = JSON.parse(raw) as Parameters<Room['join']>[1];
    if (m.type !== 'hello') {
      FakeSocket.room.receive(this.playerId, m, performance.now(), this.link);
      return;
    }
    const joined = FakeSocket.room.join(this.link, m);
    if (joined.ok) this.playerId = joined.playerId;
  }
  close(): void {
    this.readyState = 3;
  }
}

test('a world that stops arriving is noticed at once and gets a fresh line, even while the old one still answers', async (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const real = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = real;
  });
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  let tokens = 0;
  FakeSocket.room = new Room({ code: 'T', solo: false, makeSeed: () => 7, makeToken: () => `t${(tokens += 1)}` });

  const net = new GameClient(() => 'ws://test');
  const joined = net.joinOnline('A', null, emptyProfile());
  FakeSocket.all[0].onopen?.();
  await joined;
  net.send({ type: 'start' });
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 30; i += 1) {
      now += 1000 / 30;
      t.mock.timers.tick(1000 / 30);
      FakeSocket.room.tick(now);
      net.update(emptyInput(), now);
      net.frame(now);
    }
  };

  run(2);
  assert.ok(net.stats.quietMs < 200, 'a healthy line');
  FakeSocket.all[0].stalled = true;
  run(1.5);
  assert.equal(net.status, 'online');
  assert.ok(net.stats.quietMs > 1000, 'the page can tell the player');
  run(3);
  assert.equal(net.status, 'reconnecting');
  assert.equal(FakeSocket.all.length, 2, 'a second line was opened');
  FakeSocket.all[1].onopen?.();
  assert.equal(net.status, 'online');
  run(2);
  assert.ok(net.stats.quietMs < 200, 'the world moves again');
  assert.equal(net.frame(now)?.snapshot.players.length, 1, 'in the same seat');

  // Coming back to a hidden page is not a dead line.
  now += 60_000;
  net.update(emptyInput(), now);
  assert.equal(net.status, 'online');
  net.leave();
});

test('four at one computer: each is steered by their own input, and the line that comes back brings them all', async (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const real = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = real;
  });
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  FakeSocket.all = [];
  let tokens = 0;
  FakeSocket.room = new Room({ code: 'T', solo: false, makeSeed: () => 7, makeToken: () => `t${(tokens += 1)}` });
  const net = new GameClient(() => 'ws://test');
  const joined = net.joinOnline('A', null, emptyProfile());
  FakeSocket.all[0].onopen?.();
  await joined;
  for (const name of ['B', 'C', 'D']) net.addGuest(name, emptyProfile());
  assert.equal(net.guestIds.length, 3);
  const refused: number[] = [];
  net.onGuest((m, id) => void (m.type === 'error' && refused.push(id)));
  net.addGuest('E', emptyProfile());
  assert.deepEqual(refused, [0], 'a fifth is turned away without costing anybody their seat');
  assert.equal(net.guestIds.length, 3);
  // The one in the middle leaves and somebody else sits down: last in line, as in the room.
  const [b, c, d] = net.guestIds;
  net.dropGuest(c);
  net.addGuest('F', emptyProfile());
  assert.deepEqual(net.guestIds.slice(0, 2), [b, d]);
  const f = net.guestIds[2];

  net.send({ type: 'start' });
  const ways = new Map([[b, { mx: 1, my: 0 }], [d, { mx: 0, my: 1 }], [f, { mx: 0, my: -1 }]]);
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i += 1) {
      now += 1000 / 60;
      t.mock.timers.tick(1000 / 60);
      FakeSocket.room.tick(now);
      net.update({ ...emptyInput(), mx: -1 }, now, new Map([...ways].map(([id, way]) => [id, { ...emptyInput(), ...way }])));
      net.frame(now);
    }
  };
  const at = (id: number): { x: number; y: number } => {
    const p = net.frame(now)?.snapshot.players.find((x) => x.id === id);
    assert.ok(p);
    return { x: p.x, y: p.y };
  };
  run(0.3);
  const was = new Map(net.guestIds.map((id) => [id, at(id)]));
  run(0.5);
  const moved = (id: number, axis: 'x' | 'y'): number => at(id)[axis] - (was.get(id)?.[axis] ?? 0);
  assert.ok(moved(b, 'x') > 20 && moved(d, 'y') > 20 && moved(f, 'y') < -20);
  assert.equal(net.frame(now)?.guestIds.length, 3);

  FakeSocket.all[0].stalled = true;
  run(5);
  FakeSocket.all.at(-1)?.onopen?.();
  assert.equal(net.status, 'online');
  assert.deepEqual(net.guestIds, [b, d, f]);
  net.leave();
  assert.deepEqual(net.guestIds, []);
});
