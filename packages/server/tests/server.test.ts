import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { PROTOCOL_VERSION, SnapshotDecoder, emptyInput, emptyProfile } from '@starbuds/shared';
import type { ServerMessage } from '@starbuds/shared';
import WebSocket from 'ws';

import { startServer, type GameServer } from '../src/server';

let server: GameServer;
let dist: string;
const script = 'console.log("starbuds");'.repeat(400);

before(async () => {
  dist = await mkdtemp(path.join(tmpdir(), 'starbuds-dist-'));
  await mkdir(path.join(dist, 'assets'));
  await writeFile(path.join(dist, 'index.html'), '<!doctype html><title>Stardust Stampede</title>');
  await writeFile(path.join(dist, 'assets/main-abc123.js'), script);
  server = await startServer({ port: 0, clientDist: dist, maxRooms: 3 });
});
after(async () => {
  await server.close();
  await rm(dist, { recursive: true });
});

class Client {
  readonly ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
  readonly log: ServerMessage[] = [];
  closeCode = 0;
  private readonly decoder = new SnapshotDecoder();

  constructor() {
    this.ws.on('message', (data: Buffer, binary) => {
      if (!binary) this.log.push(JSON.parse(data.toString()) as ServerMessage);
      else {
        const snapshot = this.decoder.decode(data);
        if (snapshot) this.log.push({ type: 'snapshot', snapshot });
      }
    });
    this.ws.on('close', (code) => (this.closeCode = code));
  }
  async hello(room: string | null = null, token: string | null = null, protocol = PROTOCOL_VERSION): Promise<this> {
    if (this.ws.readyState !== WebSocket.OPEN) await once(this.ws, 'open');
    this.say({ type: 'hello', protocol, name: 'T', room, profile: emptyProfile(), token });
    return this;
  }
  say(message: unknown): void {
    this.ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  }
  async wait<T extends ServerMessage['type']>(type: T): Promise<Extract<ServerMessage, { type: T }>> {
    for (let i = 0; i < 300; i += 1) {
      const hit = this.log.find((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`no ${type}`);
  }
  async closed(): Promise<number> {
    if (this.ws.readyState !== WebSocket.CLOSED) await once(this.ws, 'close');
    return this.closeCode;
  }
}

/** `fetch` hides content encoding, so ask by hand. */
function get(url: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }> {
  return new Promise((resolve, reject) => {
    request({ port: server.port, path: url, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', reject).end();
  });
}

test('static files: brotli, gzip, immutable assets, revalidated index, no escapes', async () => {
  const br = await get('/assets/main-abc123.js', { 'accept-encoding': 'gzip, deflate, br' });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.match(String(br.headers['cache-control']), /immutable/);
  assert.equal(brotliDecompressSync(br.body).toString(), script);
  const gz = await get('/assets/main-abc123.js', { 'accept-encoding': 'gzip, br;q=0' });
  assert.equal(gunzipSync(gz.body).toString(), script);
  const plain = await get('/assets/main-abc123.js');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(plain.body.toString(), script);
  const index = await get('/?room=ABCD');
  assert.equal(index.headers['cache-control'], 'no-cache');
  assert.equal((await get('/', { 'if-none-match': String(index.headers.etag) })).status, 304);
  assert.equal((await get('/..%2f..%2fetc%2fpasswd')).status, 403);
  assert.equal((await get('/nope')).status, 404);
  assert.equal((await get('/%')).status, 400);
});

test('two clients share a room by code, play, and one reconnects by token', async () => {
  const a = await new Client().hello();
  const { room } = await a.wait('welcome');
  assert.match(room.code, /^[BCDFGHJKMNPQRSTVWXZ]{4}$/);
  const b = await new Client().hello(room.code.toLowerCase());
  const seat = await b.wait('welcome');
  b.say({ type: 'ready', ready: true });
  await new Promise((r) => setTimeout(r, 50));
  a.say({ type: 'start' });
  await b.wait('level');
  const { snapshot } = await b.wait('snapshot');
  assert.equal(snapshot.players.length, 2);
  b.ws.terminate();
  await new Promise((r) => setTimeout(r, 50));
  const again = await new Client().hello(room.code, seat.token);
  assert.equal((await again.wait('welcome')).playerId, seat.playerId);
  await again.wait('snapshot');
  a.ws.close(1000);
  again.ws.close(1000);
});

test('refusals: unknown room, old protocol, full server; each says why', async () => {
  const lost = await new Client().hello('ZZZZ');
  assert.equal((await lost.wait('error')).code, 'no-room');
  assert.equal(await lost.closed(), 4000);
  const old = await new Client().hello(null, null, 1);
  assert.equal((await old.wait('error')).code, 'protocol');
  await new Promise((r) => setTimeout(r, 1200)); // rooms from other tests are swept
  const crowd = await Promise.all([1, 2, 3, 4].map(() => new Client().hello()));
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(crowd.filter((c) => c.log.some((m) => m.type === 'error' && m.code === 'full')).length, 1);
  for (const c of crowd) c.ws.close(1000);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(server.rooms.size, 0);
});

test('garbage, oversized frames and floods end that connection at most', async () => {
  const good = await new Client().hello();
  const { code } = (await good.wait('welcome')).room;
  const bad = new Client();
  await once(bad.ws, 'open');
  for (const junk of ['', '{', 'null', '[]', '"x"', '{"type":"input"}', '{"type":"__proto__"}']) bad.say(junk);
  bad.ws.send(Buffer.from([1, 2, 3]));
  await bad.hello(code);
  await bad.wait('welcome');
  bad.say('x'.repeat(20_000));
  assert.equal(await bad.closed(), 1009);
  const flood = await new Client().hello(code);
  await flood.wait('welcome');
  for (let i = 0; i < 2000; i += 1) flood.say({ type: 'input', input: { ...emptyInput(), seq: i } });
  await flood.closed();
  good.say({ type: 'latency', time: 5 });
  assert.equal((await good.wait('latency')).time, 5);
  good.ws.close(1000);
  await new Promise((r) => setTimeout(r, 100));
});

test('a client that stops reading does not hold the others up', async () => {
  const a = await new Client().hello();
  const { room } = await a.wait('welcome');
  a.say({ type: 'start' });
  await a.wait('snapshot');
  const stuck = await new Client().hello(room.code);
  await stuck.wait('welcome');
  stuck.say({ type: 'ready', ready: true });
  await stuck.wait('snapshot');
  stuck.ws.pause();
  const count = a.log.length;
  await new Promise((r) => setTimeout(r, 1000));
  assert.ok(a.log.length - count > 10);
  stuck.ws.terminate();
  a.ws.close(1000);
});

test('healthz reports, and closing tells players why', async () => {
  const other = await startServer({ port: 0 });
  const health = (await (await fetch(`http://127.0.0.1:${other.port}/healthz`)).json()) as Record<string, unknown>;
  assert.equal(health.ok, true);
  assert.equal(health.rooms, 0);
  const ws = new WebSocket(`ws://127.0.0.1:${other.port}`);
  const seen: string[] = [];
  ws.on('message', (d: Buffer) => seen.push(d.toString()));
  await once(ws, 'open');
  ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'T', room: null, profile: null, token: null }));
  await once(ws, 'message');
  await other.close();
  assert.ok(seen.some((s) => s.includes('restarting')));
});

test('a flood of pings from a silent socket is cut off instead of filling memory', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
  ws.on('error', () => undefined);
  await once(ws, 'open');
  const closed = once(ws, 'close');
  for (let i = 0; i < 2000 && ws.readyState === WebSocket.OPEN; i += 1) ws.ping(Buffer.alloc(100));
  await closed;
});

test('honest pings are answered', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
  await once(ws, 'open');
  const pong = once(ws, 'pong');
  ws.ping('hi');
  assert.equal(String((await pong)[0]), 'hi');
  ws.terminate();
});

test('two players over one socket: the second hears about themselves, one picture serves both', async () => {
  const a = await new Client().hello();
  await a.wait('welcome');
  a.say({ type: 'couch', message: { type: 'hello', protocol: PROTOCOL_VERSION, name: 'G', room: null, profile: emptyProfile(), token: null } });
  const { message } = await a.wait('couch');
  assert.ok(message.type === 'welcome');
  a.say({ type: 'start' });
  const { snapshot } = await a.wait('snapshot');
  assert.ok(snapshot.players.some((p) => p.id === message.playerId));
  for (let seq = 1; seq < 40; seq += 1) {
    a.say({ type: 'couch', message: { type: 'input', input: { ...emptyInput(), seq, mx: 1 } } });
    await new Promise((r) => setTimeout(r, 16));
  }
  const last = a.log.filter((m) => m.type === 'snapshot').pop();
  assert.ok(last?.type === 'snapshot');
  const at = (id: number, list: typeof snapshot.players): number => list.find((p) => p.id === id)?.x ?? 0;
  assert.ok(at(message.playerId, last.snapshot.players) > at(message.playerId, snapshot.players) + 20);
  a.ws.close(1000, 'leave');
  await a.closed();
});
