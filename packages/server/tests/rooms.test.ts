import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PROTOCOL_VERSION, emptyProfile } from '@starbuds/shared';

import { RoomHost } from '../src/rooms';

test('a full server gives up deserted lobbies, never an occupied one or a run its players may return to', () => {
  const host = new RoomHost({ maxRooms: 3, seed: 1, onBroken: () => undefined });
  const link = { send: () => undefined };
  const open = () => {
    const room = host.create();
    assert.ok(room);
    const seat = room.join(link, {
      type: 'hello', protocol: PROTOCOL_VERSION, name: 'x', room: null, profile: emptyProfile(), token: null
    });
    assert.ok(seat.ok);
    return { room, id: seat.playerId };
  };
  const occupied = open();
  const dropped = open();
  dropped.room.receive(dropped.id, { type: 'ready', ready: true }, 0);
  dropped.room.receive(dropped.id, { type: 'start' }, 0);
  assert.ok(dropped.room.world);
  dropped.room.disconnect(dropped.id, link, false, 0);
  const deserted = open();
  assert.equal(host.create(), null);

  deserted.room.disconnect(deserted.id, link, false, 0);
  assert.ok(host.create());
  assert.equal(host.find(deserted.room.code), undefined);
  assert.equal(host.find(occupied.room.code), occupied.room);
  assert.equal(host.find(dropped.room.code), dropped.room);
});
