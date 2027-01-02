import { WebSocket, type RawData } from 'ws';

import { PROTOCOL_VERSION, SnapshotEncoder, cullSnapshot } from '@starbuds/shared';
import type { ServerMessage } from '@starbuds/shared';
import { parseClientMessage } from '@starbuds/sim';
import type { Room, RoomLink } from '@starbuds/sim';

import type { RoomHost } from './rooms';

const HELLO_TIMEOUT_MS = 10_000;
/** Unsent bytes at which we stop adding snapshots, and at which we give up on the client. */
const SLOW_BYTES = 24 * 1024;
const DEAD_BYTES = 1024 * 1024;
/**
 * Far above any honest client; the room's own limits handle the merely chatty. Four people at one computer send 240 a
 * second, and a line that stalled for a moment delivers them all at once.
 */
const MAX_MESSAGES_PER_SECOND = 1000;

/** Close codes the client understands: do not try to reconnect after these. */
export const CLOSE_REFUSED = 4000;
export const CLOSE_REPLACED = 4001;

/** One websocket: handshake, then a pipe between the socket and its seat in a room. */
export class Connection implements RoomLink {
  alive = true;
  room: Room | null = null;
  private playerId = 0;
  private readonly encoder = new SnapshotEncoder();
  private windowStart = 0;
  private windowCount = 0;
  private readonly helloTimer: NodeJS.Timeout;

  constructor(private readonly ws: WebSocket, private readonly host: RoomHost, private readonly draining: () => boolean) {
    this.helloTimer = setTimeout(() => {
      if (!this.room) ws.terminate();
    }, HELLO_TIMEOUT_MS);
    ws.on('message', (data, isBinary) => this.onMessage(data, isBinary));
    ws.on('pong', () => {
      if (this.admit(performance.now())) this.alive = true;
    });
    ws.on('ping', (data) => {
      if (this.admit(performance.now()) && ws.bufferedAmount < SLOW_BYTES) ws.pong(data);
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', (code) => {
      clearTimeout(this.helloTimer);
      // 1000 is the client's Leave button. A vanished tab or network keeps its seat for a minute.
      this.room?.disconnect(this.playerId, this, code === 1000, performance.now());
    });
  }

  /* ----- RoomLink ----- */

  send(message: ServerMessage): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    if (message.type !== 'snapshot') {
      this.ws.send(JSON.stringify(message));
      return;
    }
    const seen = cullSnapshot(message.snapshot, this.room?.screenOf(this.playerId) ?? [this.playerId], this.room?.tallnessOf(this.playerId));
    this.ws.send(this.encoder.encode(seen, seen.players.find((p) => p.id === this.playerId)));
  }

  ready(): boolean {
    if (this.ws.bufferedAmount > DEAD_BYTES) this.ws.terminate();
    return this.ws.bufferedAmount < SLOW_BYTES;
  }

  replaced(): void {
    this.refuse('kicked', 'You joined from another window.', CLOSE_REPLACED);
  }

  /* ----- Heartbeat and shutdown ----- */

  heartbeat(): void {
    if (!this.alive || this.ws.bufferedAmount > DEAD_BYTES) {
      this.ws.terminate();
      return;
    }
    this.alive = false;
    if (this.ws.readyState === WebSocket.OPEN) this.ws.ping();
  }

  refuse(code: Extract<ServerMessage, { type: 'error' }>['code'], message: string, close = CLOSE_REFUSED): void {
    this.send({ type: 'error', code, message });
    this.ws.close(close, code);
  }

  /* ----- Incoming ----- */

  /** Counts every kind of frame, control frames included. False once the flood limit has closed the socket. */
  private admit(now: number): boolean {
    if (now - this.windowStart > 1000) {
      this.windowStart = now;
      this.windowCount = 0;
    }
    this.windowCount += 1;
    if (this.windowCount > MAX_MESSAGES_PER_SECOND) {
      this.ws.terminate();
      return false;
    }
    return true;
  }

  private onMessage(data: RawData, isBinary: boolean): void {
    const now = performance.now();
    if (!this.admit(now) || isBinary) return;
    let raw: unknown;
    try {
      // `data` is a Buffer: we never set binaryType to anything else.
      raw = JSON.parse((data as Buffer).toString('utf8'));
    } catch {
      return;
    }
    if (this.room) this.room.receive(this.playerId, raw, now, this);
    else this.hello(raw);
  }

  private hello(raw: unknown): void {
    const message = parseClientMessage(raw);
    if (message?.type !== 'hello') return;
    if (message.protocol !== PROTOCOL_VERSION) {
      this.refuse('protocol', 'The game has been updated. Refresh the page.');
      return;
    }
    if (this.draining()) {
      this.refuse('kicked', 'The server is restarting. Try again in a moment.');
      return;
    }
    const room = message.room ? this.host.find(message.room) : this.host.create();
    if (!room) {
      if (message.room) this.refuse('no-room', `There is no room ${message.room}. It may have closed.`);
      else this.refuse('full', 'The server is full. Try again in a few minutes, or play solo.');
      return;
    }
    const result = room.join(this, message);
    if (!result.ok) {
      this.refuse(result.code, result.message);
      return;
    }
    this.room = room;
    this.playerId = result.playerId;
    this.encoder.reset();
  }
}
