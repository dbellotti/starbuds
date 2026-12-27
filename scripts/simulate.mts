/**
 * Headless balance runs.
 *   npm run simulate -- [--runs 12] [--class hen,frog] [--night 1] [--players 1] [--skill decent] [--seed 1] [--ranks 0]
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

import { CLASS_IDS, META_UPGRADES, TICK_RATE, type ClassId } from '../packages/shared/src/index.ts';
import { BOT_SKILL, botInput } from '../packages/sim/src/bot.ts';
import { damageLedger } from '../packages/sim/src/enemies/kit.ts';
import { World } from '../packages/sim/src/world.ts';

type Skill = keyof typeof BOT_SKILL;
interface Job { seed: number; classId: ClassId; night: number; players: number; skill: Skill; ranks: number }
interface Result {
  classId: ClassId; seed: number; outcome: string; stage: number; seconds: number; stageSeconds: number[]; bossSeconds: number[];
  levels: number[]; dps: number[]; hurt: number[]; taken: number; hurtBy: Record<string, number>; killedBy: string; kills: number;
  stardust: number; build: string[]; msAvg: number; msP99: number; msMax: number; peakEnemies: number;
}

const MAX_SECONDS = 1500;

function play(job: Job): Result {
  const ranks = Object.fromEntries(
    Object.values(META_UPGRADES).map((m) => [m.id, Math.min(m.costs.length, job.ranks)])
  );
  const players = Array.from({ length: job.players }, (_, i) => ({
    id: i + 1, name: `bot${i + 1}`, ranks,
    classId: i === 0 ? job.classId : CLASS_IDS[(CLASS_IDS.indexOf(job.classId) + i) % CLASS_IDS.length]
  }));
  const w = new World({ seed: job.seed, night: job.night, solo: job.players === 1, players });
  const hero = w.players[0];
  const samples: number[] = [];
  const stageSeconds: number[] = [];
  const bossSeconds: number[] = [];
  const levels: number[] = [];
  const dps: number[] = [];
  const hurt: number[] = [];
  let stageStart = 0;
  let bossStart = 0;
  let damageAt = 0;
  let takenAt = 0;
  let peak = 0;
  const closeStage = (): void => {
    const span = Math.max(1, w.time - stageStart);
    stageSeconds.push(span);
    levels.push(hero.level);
    dps.push((hero.totals.damage - damageAt) / span);
    stageStart = w.time;
    damageAt = hero.totals.damage;
    hurt.push(hero.totals.taken - takenAt);
    takenAt = hero.totals.taken;
  };
  while (!w.outcome && w.time < MAX_SECONDS) {
    for (const p of w.players) w.setInput(p.id, botInput(w, p.id, BOT_SKILL[job.skill]));
    const stage = w.stage.index;
    const t0 = performance.now();
    w.step();
    if (!w.paused) samples.push(performance.now() - t0);
    peak = Math.max(peak, w.enemies.length);
    for (const ev of w.takeEvents()) {
      if (ev.type === 'boss-spawn') bossStart = w.time;
      else if (ev.type === 'boss-dead') bossSeconds.push(w.time - bossStart);
    }
    if (w.stage.index !== stage) closeStage();
  }
  closeStage();
  samples.sort((a, b) => a - b);
  return {
    classId: job.classId, seed: job.seed, outcome: w.outcome ?? 'timeout', stage: w.stage.index, seconds: w.time,
    stageSeconds, bossSeconds, levels, dps, hurt, taken: hero.totals.taken, hurtBy: damageLedger(w),
    killedBy: w.outcome === 'defeat' ? `s${w.stage.index + 1} ${w.killedBy ?? 'hazard'}${w.stage.phase === 'boss' ? ' (boss)' : ''}` : '',
    kills: hero.totals.kills, stardust: hero.totals.stardust, build: hero.buildOrder,
    msAvg: samples.reduce((a, b) => a + b, 0) / samples.length, msP99: samples[Math.floor(samples.length * 0.99)],
    msMax: samples[samples.length - 1], peakEnemies: peak
  };
}

function option(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const show = (n: number, digits = 0): string => (Number.isFinite(n) ? n.toFixed(digits) : '-');

function report(title: string, rs: Result[]): Record<string, string | number> {
  const at = (pick: (r: Result) => number[], i: number, digits = 0): string =>
    show(mean(rs.map((r) => pick(r)[i]).filter((v): v is number => v !== undefined)), digits);
  const finished = (r: Result): number[] => (r.outcome === 'victory' ? r.levels : r.levels.slice(0, -1));
  return {
    class: title, runs: rs.length, 'win %': show((rs.filter((r) => r.outcome === 'victory').length / rs.length) * 100),
    'reach s2/s3 %': [1, 2].map((s) => show((rs.filter((r) => r.stage >= s).length / rs.length) * 100)).join('/'),
    'level end s1/s2/s3': [0, 1, 2].map((i) => at(finished, i, 1)).join('/'),
    'stage s': [0, 1, 2].map((i) => at((r) => (r.outcome === 'victory' ? r.stageSeconds : r.stageSeconds.slice(0, -1)), i)).join('/'),
    'boss s': [0, 1, 2].map((i) => at((r) => r.bossSeconds, i)).join('/'),
    dps: [0, 1, 2].map((i) => at((r) => r.dps, i)).join('/'),
    hurt: [0, 1, 2].map((i) => at((r) => r.hurt, i)).join('/'), kills: show(mean(rs.map((r) => r.kills))),
    dust: show(mean(rs.map((r) => r.stardust))), 'run s': show(mean(rs.map((r) => r.seconds)))
  };
}

function tally(rs: Result[], pick: (r: Result) => Record<string, number>): string {
  const all: Record<string, number> = {};
  for (const r of rs) for (const [k, v] of Object.entries(pick(r))) all[k] = (all[k] ?? 0) + v;
  const total = Object.values(all).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(all).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${show((v / total) * 100)}%`).join(', ');
}

async function main(): Promise<void> {
  const runs = Number(option('runs', '12'));
  const classes = option('class', CLASS_IDS.join(',')).split(',') as ClassId[];
  const first = Number(option('seed', '1'));
  const jobs: Job[] = classes.flatMap((classId) =>
    Array.from({ length: runs }, (_, i) => ({
      seed: first + i * 101, classId, night: Number(option('night', '1')), players: Number(option('players', '1')),
      skill: option('skill', 'decent') as Skill, ranks: Number(option('ranks', '0'))
    }))
  );
  const results: Result[] = [];
  const started = performance.now();
  const queue = [...jobs];
  const workers = Math.min(jobs.length, Number(option('workers', String(availableParallelism()))));
  await Promise.all(
    Array.from({ length: workers }, () => new Promise<void>((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), ['--worker']);
      const feed = (): void => {
        const job = queue.shift();
        if (job) child.send(job);
        else child.disconnect();
      };
      child.on('message', (r: Result) => {
        results.push(r);
        feed();
      });
      child.on('exit', (code) => (code ? reject(new Error(`worker exited with ${code}`)) : resolve()));
      feed();
    }))
  );
  results.sort((a, b) => a.classId.localeCompare(b.classId) || a.seed - b.seed);
  console.table([...classes.map((c) => report(c, results.filter((r) => r.classId === c))), report('ALL', results)]);
  console.log('killed by:   ', tally(results.filter((r) => r.killedBy), (r) => ({ [r.killedBy]: 1 })) || 'nobody died');
  console.log('damage from: ', tally(results, (r) => r.hurtBy));
  const timeouts = results.filter((r) => r.outcome === 'timeout');
  if (timeouts.length) console.log('TIMEOUTS:    ', timeouts.map((r) => `${r.classId}#${r.seed} stage ${r.stage + 1}`).join(', '));
  console.log(
    `ms per tick:  avg ${show(mean(results.map((r) => r.msAvg)), 3)}  p99 ${show(mean(results.map((r) => r.msP99)), 3)}` +
    `  worst ${show(Math.max(...results.map((r) => r.msMax)), 1)}  peak enemies ${Math.max(...results.map((r) => r.peakEnemies))}`
  );
  const simulated = results.reduce((a, r) => a + r.seconds, 0);
  const wall = (performance.now() - started) / 1000;
  console.log(`${results.length} runs, ${show(simulated / 60)} game minutes at ${TICK_RATE} Hz in ${show(wall, 1)} s`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(results));
}

if (process.argv.includes('--worker')) {
  process.on('message', (job: Job) => process.send?.(play(job)));
} else void main();
