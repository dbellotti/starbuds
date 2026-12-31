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
