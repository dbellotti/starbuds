import { Room, parseClientMessage, type RoomLink } from '@starbuds/sim';

/**
 * Solo play: the same Room the server runs, stepped once per input message. The page's input clock is therefore
 * the only clock: prediction is exact, and a hidden tab simply stops time.
 *
 * A second player on the same computer has a seat of their own. Their messages come and go wrapped in `couch`, and
 * their input is posted just before the host's, so both act on the same tick.
 */
const scope = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<unknown>) => void) | null };
const room = new Room({
  code: 'SOLO', solo: true,
  makeSeed: () => crypto.getRandomValues(new Uint32Array(1))[0],
  makeToken: () => crypto.randomUUID()
});
// postMessage clones, so nothing here shares memory with the view.
const link: RoomLink = { send: (message) => scope.postMessage(message) };
let playerId = 0;
// Both look at the same screen, so the guest only needs what is theirs alone.
const guestLink: RoomLink = {
  send: (message) => {
    if (message.type === 'welcome' || message.type === 'draft' || message.type === 'profile') scope.postMessage({ couch: message });
  }
};
let guestId = 0;

function fromGuest(raw: unknown): void {
  const now = performance.now();
  if (raw === null) {
    if (guestId) room.disconnect(guestId, guestLink, true, now);
    guestId = 0;
    return;
  }
  const message = parseClientMessage(raw);
  if (!message) return;
  if (message.type !== 'hello') {
    if (guestId) room.receive(guestId, message, now);
  } else if (playerId && !guestId) {
    const result = room.join(guestLink, message);
    if (result.ok) guestId = result.playerId;
  }
}

scope.onmessage = (e) => {
  if (e.data !== null && typeof e.data === 'object' && 'couch' in e.data) {
    fromGuest(e.data.couch);
    return;
  }
  const message = parseClientMessage(e.data);
  if (!message) return;
  const now = performance.now();
  if (message.type === 'hello') {
    if (playerId) return;
    const result = room.join(link, message);
    if (result.ok) playerId = result.playerId;
    return;
  }
  room.receive(playerId, message, now);
  if (message.type === 'input') room.tick(now);
};
