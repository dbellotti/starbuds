#!/usr/bin/env node
/** Builds the client and serves the whole game from one port, as in production: `npm run play`. PORT changes the port. */
import { spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

// Empty means "connect back to wherever the page came from", which is what lets a LAN address or a tunnel work.
const env = { ...process.env, VITE_SERVER_PORT: '', VITE_SERVER_ORIGIN: '' };
const build = spawnSync('npm run build --workspace=@starbuds/client', { shell: true, stdio: 'inherit', env });
if (build.status !== 0) {
  console.error('\nThe build failed. If you just pulled, run `npm install` and try again.');
  process.exit(build.status ?? 1);
}

const port = process.env.PORT?.trim() || '7777';
Object.assign(process.env, { PORT: port, CLIENT_DIST: 'packages/client/dist' });
try {
  await import('../packages/server/src/index.ts');
} catch (error) {
  if (error?.code !== 'EADDRINUSE') throw error;
  console.error(`\nPort ${port} is taken, perhaps by a game that is still running. Stop that one, or pick another port with PORT.`);
  process.exit(1);
}

const lan = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal);
console.log(`\n  Play here:      http://localhost:${port}`);
for (const { address } of lan) console.log(`  Same network:   http://${address}:${port}`);
console.log(`  Anywhere else:  cloudflared tunnel --url http://localhost:${port}`);
console.log('\n  Host from the address your friend will use, so the invite link works for them. Ctrl+C stops the game.\n');
