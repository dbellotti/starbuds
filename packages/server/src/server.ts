import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';

import { Connection } from './connection';
import { RoomHost } from './rooms';
import { createStaticFileHandler } from './staticFiles';

export interface ServerOptions {
  port: number;
  clientDist?: string | null;
  /** Fixes every run's seed, for reproducing bugs. */
  seed?: number | null;
  maxRooms?: number;
  maxConnections?: number;
}

export interface GameServer {
  port: number;
  rooms: RoomHost;
  /** Refuses newcomers, gives running games `graceMs` to finish, then closes everything. */
  close(graceMs?: number): Promise<void>;
}

const HEARTBEAT_MS = 10_000;
/** A hello with a full profile is under 1 kB. */
const MAX_PAYLOAD = 8 * 1024;

export async function startServer(options: ServerOptions): Promise<GameServer> {
  const connections = new Set<Connection>();
  const maxConnections = options.maxConnections ?? 400;
  let draining = false;

  const rooms = new RoomHost({
    maxRooms: options.maxRooms ?? 150,
    seed: options.seed ?? null,
    onBroken: (room) => {
      for (const c of connections) {
        if (c.room === room) c.refuse('kicked', 'Something broke in this run. Sorry! Please start a new room.');
      }
    }
  });

  const serveFile = options.clientDist ? createStaticFileHandler(options.clientDist) : null;
  const http: Server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/healthz') {
      const body = {
        ok: !draining, rooms: rooms.size, playing: rooms.playing, connections: connections.size,
        tickMs: Number(rooms.stats.tickMs.toFixed(3)), worstTickMs: Number(rooms.stats.worstMs.toFixed(2)),
        droppedTicks: rooms.stats.dropped, rssMb: Math.round(process.memoryUsage.rss() / 1048576)
      };
      rooms.stats.worstMs = 0;
      res.writeHead(draining ? 503 : 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
      return;
    }
    const notFound = (): void => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    };
    if (!serveFile) {
      notFound();
      return;
    }
    serveFile(req, res).then((served) => {
      if (!served) notFound();
    }, (error: unknown) => {
      console.error('[http]', error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  // Snapshots are already dense, and per-socket deflate contexts would eat the 512 MB machine.
  // autoPong is off so that Connection can count pings: unread automatic pongs would pile up in memory without limit.
  const wss = new WebSocketServer({ server: http, perMessageDeflate: false, maxPayload: MAX_PAYLOAD, autoPong: false });
  wss.on('connection', (ws) => {
    const connection = new Connection(ws, rooms, () => draining);
    connections.add(connection);
    ws.on('close', () => connections.delete(connection));
    if (connections.size > maxConnections) connection.refuse('full', 'The server is full. Try again soon, or play solo.');
  });
  wss.on('error', (error) => console.error('[ws]', error));

  const heartbeat = setInterval(() => {
    for (const c of connections) c.heartbeat();
  }, HEARTBEAT_MS);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port, () => resolve());
  });
  rooms.start();

  return {
    port: (http.address() as AddressInfo).port,
    rooms,
    async close(graceMs = 0) {
      draining = true;
      http.close();
      const deadline = performance.now() + graceMs;
      while (rooms.playing > 0 && performance.now() < deadline) await new Promise((r) => setTimeout(r, 100));
      rooms.stop();
      clearInterval(heartbeat);
      for (const c of connections) c.refuse('kicked', 'The server is restarting. Try again in a moment.');
      await new Promise((r) => setTimeout(r, 100));
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      http.closeAllConnections();
    }
  };
}
