import { Room, parseClientMessage, type RoomLink } from '@starbuds/sim';

/**
 * Solo play: the same Room the server runs, stepped once per input message. The page's input clock is therefore
 * the only clock: prediction is exact, and a hidden tab simply stops time.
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

scope.onmessage = (e) => {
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
