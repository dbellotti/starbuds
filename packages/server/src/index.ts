import { startServer } from './server';

const number = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw);
  return raw?.trim() && Number.isFinite(n) ? n : fallback;
};

const server = await startServer({
  port: number(process.env.PORT ?? process.env.VITE_SERVER_PORT, 7777),
  clientDist: process.env.CLIENT_DIST || null,
  seed: process.env.LEVEL_SEED ? number(process.env.LEVEL_SEED, 1) : null
});
console.log(`Stardust Stampede server listening on ${server.port}`);

let closing = false;
const shutdown = (signal: string): void => {
  if (closing) return;
  closing = true;
  console.log(`${signal}: draining ${server.rooms.playing} running games`);
  // Fly kills after `kill_timeout` (5 s unless raised in fly.toml).
  void server.close(number(process.env.DRAIN_MS, 3500)).then(() => process.exit(0));
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
