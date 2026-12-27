/**
 * Four bots play a real online run through the real client net code, optionally behind a bad network.
 *
 *   npx tsx scripts/net-bots.mts [--seconds 30] [--delay 50] [--jitter 20] [--drop] [--port 7811]
 *
 * --delay is one way in ms (so 50 = 100 ms ping), --jitter adds up to that much more at random, --drop cuts every
 * connection half way through. Exits non-zero if a budget is broken.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { CLASS_IDS, emptyInput, emptyProfile } from '../packages/shared/src/index';
import type { RoomState } from '../packages/shared/src/index';
import { GameClient } from '../packages/client/src/net/client';

const { values: args } = parseArgs({
  options: {
    seconds: { type: 'string', default: '30' }, delay: { type: 'string', default: '0' },
    jitter: { type: 'string', default: '0' }, drop: { type: 'boolean', default: false },
    port: { type: 'string', default: '7811' }, seed: { type: 'string', default: '5' }
  }
});
const PORT = Number(args.port);
const DELAY = Number(args.delay);
const JITTER = Number(args.jitter);
const root = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** TCP pipe that delays each chunk but keeps order, as a real network under TCP does. */
async function startProxy(target: number): Promise<{ port: number; cut(): void; close(): void }> {
  const sockets = new Set<net.Socket>();
  const pipe = (from: net.Socket, to: net.Socket): void => {
    let last = 0;
    from.on('data', (chunk) => {
      last = Math.max(last, performance.now() + DELAY + Math.random() * JITTER);
      setTimeout(() => to.writable && to.write(chunk), last - performance.now());
    });
    from.on('close', () => to.destroy());
    from.on('error', () => to.destroy());
  };
  const server = net.createServer((client) => {
    const upstream = net.connect(target, '127.0.0.1');
    client.setNoDelay(true);
    upstream.setNoDelay(true);
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    pipe(client, upstream);
    pipe(upstream, client);
  });
  server.listen(0);
  await once(server, 'listening');
  return { port: (server.address() as net.AddressInfo).port, cut: () => sockets.forEach((s) => s.destroy()), close: () => server.close() };
}

class Bot {
  readonly net: GameClient;
  room: RoomState | null = null;
  id = 0;
  frames = 0;
  runs = 0;
  events = 0;
  reconnects = 0;
  kbps: number[] = [];
  hz: number[] = [];
  peakEnemies = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(readonly index: number, url: string) {
    this.net = new GameClient(() => url);
    this.net.onStatus((s) => {
      if (s === 'reconnecting') this.reconnects += 1;
    });
    this.net.onMessage((m) => {
      if (m.type === 'welcome') this.id = m.playerId;
      if (m.type === 'welcome' || m.type === 'room') {
        if (m.room.phase === 'playing' && this.room?.phase !== 'playing') this.runs += 1;
        this.room = m.room;
        if (m.room.phase !== 'playing') this.lobby(m.room);
      }
      if (m.type === 'draft' && m.draft) {
        const { id, cards } = m.draft;
        setTimeout(() => this.net.send({ type: 'draft-pick', draftId: id, index: (id + this.index) % cards.length }), 200);
      }
      if (m.type === 'error') console.log(`bot ${this.index}: ${m.message}`);
    });
  }

  lobby(room: RoomState): void {
    if (room.phase === 'summary') setTimeout(() => this.net.send({ type: 'back-to-lobby' }), 100);
    else if (!room.players.find((p) => p.id === this.id)?.ready) setTimeout(() => this.net.send({ type: 'ready', ready: true }), 200);
    const me = room.players.find((p) => p.id === this.id);
    if (me?.isHost && room.phase === 'lobby') setTimeout(() => this.net.send({ type: 'start' }), 700);
  }

  play(): void {
    let sampled = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      const input = emptyInput();
      const f = this.net.frame(now);
      const me = f?.snapshot.players.find((p) => p.id === this.id);
      if (f && me) {
        const t = now / 1000 + this.index * 2;
        input.mx = Math.cos(t * 0.9) * 0.9;
        input.my = Math.sin(t * 1.3);
        let best = Infinity;
        for (const e of f.snapshot.enemies) {
          const d = Math.hypot(e.x - me.x, e.y - me.y);
          if (d < best) {
            best = d;
            input.ax = e.x;
            input.ay = e.y;
          }
        }
        input.primary = best < 420;
        input.secondary = best < 250;
        input.ultimate = best < 250 && Math.floor(t * 4) % 2 === 0;
        input.dash = Math.floor(t * 3) % 11 === 0;
        this.frames += 1;
        this.peakEnemies = Math.max(this.peakEnemies, f.snapshot.enemies.length);
      }
      this.net.update(input, now);
      this.events += this.net.takeEvents().length;
      if (now - sampled > 1000 && f) {
        sampled = now;
        this.kbps.push(this.net.stats.kbps);
        this.hz.push(this.net.stats.snapshotHz);
      }
    }, 16);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.net.leave();
  }
}

const server = spawn(process.execPath, ['--import', 'tsx', 'packages/server/src/index.ts'], {
  cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), LEVEL_SEED: args.seed }
});
const exited = once(server, 'exit');
// Never leave the server behind, however this script ends.
process.on('exit', () => server.kill('SIGKILL'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(1));
let failed = false;
const check = (ok: boolean, what: string): void => {
  if (!ok) failed = true;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const bots: Bot[] = [];
let proxy: Awaited<ReturnType<typeof startProxy>> | null = null;
try {
  await Promise.race([once(server.stdout, 'data'), exited.then(() => { throw new Error('The server did not start.'); })]);
  proxy = await startProxy(PORT);
  const url = `ws://127.0.0.1:${proxy.port}`;
  for (let i = 0; i < 4; i += 1) {
    const bot = new Bot(i, url);
    bots.push(bot);
    await bot.net.joinOnline(`Bot ${i}`, bots[0].room?.code ?? null, emptyProfile());
    bot.net.send({ type: 'pick-class', classId: CLASS_IDS[i] });
    bot.play();
  }
  const ticks: number[] = [];
  let worst = 0;
  const seconds = Number(args.seconds);
  for (let s = 0; s < seconds; s += 1) {
    await sleep(1000);
    if (args.drop && s === Math.floor(seconds / 2)) proxy.cut();
    const health = (await (await fetch(`http://127.0.0.1:${PORT}/healthz`)).json()) as Record<string, number>;
    ticks.push(health.tickMs);
    if (s > 2) worst = Math.max(worst, health.worstTickMs);
    if (s === seconds - 1) console.log('server', JSON.stringify(health));
  }
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  for (const b of bots) {
    const e = b.net.predictor.error;
    console.log(
      `bot ${b.index} (${CLASS_IDS[b.index]}): ${mean(b.kbps).toFixed(1)} kB/s (peak ${Math.max(...b.kbps).toFixed(1)}), ` +
      `${mean(b.hz).toFixed(1)} snapshots/s, ping ${b.net.stats.pingMs.toFixed(0)} ms, enemies seen up to ${b.peakEnemies}, ` +
      `prediction error mean ${(e.sum / e.count).toFixed(3)} worst ${e.worst.toFixed(1)} units, ` +
      `${((100 * e.over2) / e.count).toFixed(2)}% over 2, ${b.events} events, ${b.runs} runs, ${b.reconnects} reconnects`
    );
    check(b.net.status === 'online' && b.frames > 100, `bot ${b.index} is online and drew ${b.frames} frames`);
    // The peak is the one-off level download.
    const sorted = [...b.kbps].sort((x, y) => x - y);
    check(sorted[Math.floor(sorted.length * 0.9)] < 25, `bot ${b.index} stays under 25 kB/s`);
    check(mean(b.hz) > (args.drop ? 11 : 13), `bot ${b.index} gets about 15 snapshots a second`);
    check(e.sum / e.count < 1.5, `bot ${b.index} prediction error is small`);
    if (args.drop) check(b.reconnects > 0, `bot ${b.index} came back after losing the line`);
  }
  console.log(`tick mean ${mean(ticks).toFixed(2)} ms, worst ${worst.toFixed(1)} ms`);
  check(mean(ticks) < 4, 'server tick under 4 ms');
} catch (error) {
  console.error(error);
  failed = true;
} finally {
  for (const b of bots) b.stop();
  proxy?.close();
  server.kill('SIGTERM');
  await exited;
}
process.exit(failed ? 1 : 0);
