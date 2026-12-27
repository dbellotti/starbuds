/**
 * Starts the real server as production does, plays for a second as one client, and checks that the hero moved.
 * Also checks that the built client is served when packages/client/dist exists.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

import { PROTOCOL_VERSION, SnapshotDecoder, emptyInput, emptyProfile } from '../packages/shared/src/index.ts';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.SMOKE_PORT ?? 7780);
const dist = path.join(root, 'packages/client/dist');
const hasClient = existsSync(path.join(dist, 'index.html'));

function within(ms, what, promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out waiting for ${what}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function main() {
  const server = spawn(process.execPath, ['--import', 'tsx/esm', 'packages/server/src/index.ts'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: String(port), LEVEL_SEED: '1234', CLIENT_DIST: hasClient ? dist : '' }
  });
  const exited = once(server, 'exit');
  try {
    await within(15000, 'the server to listen', Promise.race([
      once(server.stdout, 'data'),
      exited.then(([code]) => { throw new Error(`Server exited early with code ${code}`); })
    ]));

    const health = await (await fetch(`http://127.0.0.1:${port}/healthz`)).json();
    if (!health.ok) throw new Error('healthz is not ok');
    if (hasClient) {
      const page = await fetch(`http://127.0.0.1:${port}/`);
      if (!page.ok || !(await page.text()).includes('<title>')) throw new Error('The client is not being served');
    }

    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await within(5000, 'the socket', once(ws, 'open'));
    const send = (message) => ws.send(JSON.stringify(message));
    const decoder = new SnapshotDecoder();
    let first = null;
    let last = null;
    let snapshots = 0;
    let bytes = 0;
    let level = null;
    const problem = new Promise((_, reject) => {
      ws.on('message', (data, binary) => {
        if (binary) {
          last = decoder.decode(data);
          first ??= last;
          snapshots += 1;
          bytes += data.length;
          return;
        }
        const message = JSON.parse(data.toString());
        if (message.type === 'welcome') send({ type: 'start' });
        if (message.type === 'level') level = message.level;
        if (message.type === 'error') reject(new Error(message.message));
      });
    });
    send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Smoke', room: null, profile: emptyProfile(), token: null });
    let seq = 0;
    const walk = setInterval(() => send({ type: 'input', input: { ...emptyInput(), seq: (seq += 1), mx: 1 } }), 33);
    await within(8000, 'twenty snapshots', Promise.race([problem, (async () => {
      while (snapshots < 20) await new Promise((r) => setTimeout(r, 20));
    })()]));
    clearInterval(walk);

    if (!level) throw new Error('No level arrived');
    const moved = last.players[0].x - first.players[0].x;
    if (!(moved > 50)) throw new Error(`The hero barely moved (${moved.toFixed(1)} units)`);
    console.log(
      `Smoke test passed: ${snapshots} snapshots, ${Math.round(bytes / snapshots)} B each, hero walked ${moved.toFixed(0)} units` +
      `${hasClient ? ', client served' : ' (no client build to check)'}`
    );
    ws.close(1000);
  } finally {
    server.kill('SIGTERM');
    const [code] = await exited;
    if (code !== 0) throw new Error(`Server did not shut down cleanly (code ${code})`);
  }
}

main().catch((error) => {
  console.error('[smoke-test] failed:', error);
  process.exitCode = 1;
});
