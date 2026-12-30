/**
 * Headless balance runs.
 *   npm run simulate -- [--runs 12] [--class hen,frog] [--night 1] [--players 1] [--skill newcomer|novice|decent|expert] [--seed 1] [--ranks 0]
 *   npm run simulate -- --cards --runs 150   random drafts, then every card ranked by its effect on boss fights
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

import { CLASS_IDS, META_UPGRADES, TICK_RATE, type ClassId } from '../packages/shared/src/index.ts';
import { BOT_SKILL, botInput } from '../packages/sim/src/bot.ts';
import { World } from '../packages/sim/src/world.ts';

type Skill = keyof typeof BOT_SKILL;
interface Job { seed: number; classId: ClassId; night: number; players: number; skill: Skill; ranks: number; random: boolean }
/** One boss fight: what the hero brought and how it went. */
interface Fight { stage: number; build: string[]; dps: number; won: boolean }
interface Result {
  classId: ClassId; seed: number; outcome: string; stage: number; seconds: number; stageSeconds: number[]; bossSeconds: number[];
  levels: number[]; dps: number[]; hurt: number[]; taken: number; hurtBy: Record<string, number>; killedBy: string; kills: number;
  stardust: number; build: string[]; fights: Fight[]; msAvg: number; msP99: number; msMax: number; peakEnemies: number;
}

const hurtBy = (hero: World['players'][number]): Record<string, number> => {
  const all: Record<string, number> = {};
  for (const r of hero.records) for (const [k, v] of Object.entries(r.hurtBy)) all[k] = (all[k] ?? 0) + v;
  return all;
};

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
  const skill = { ...BOT_SKILL[job.skill], randomDraft: job.random || BOT_SKILL[job.skill].randomDraft };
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
  const fights: Fight[] = [];
  let fight: Fight | null = null;
  let fightDamage = 0;
  const endFight = (won: boolean): void => {
    if (!fight) return;
    fight.dps = (hero.totals.damage - fightDamage) / Math.max(1, w.time - bossStart);
    fight.won = won;
    fights.push(fight);
    fight = null;
  };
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
    for (const p of w.players) w.setInput(p.id, botInput(w, p.id, skill));
    const stage = w.stage.index;
    const t0 = performance.now();
    w.step();
    if (!w.paused) samples.push(performance.now() - t0);
    peak = Math.max(peak, w.enemies.length);
    for (const ev of w.takeEvents()) {
      if (ev.type === 'boss-spawn') {
        bossStart = w.time;
        fightDamage = hero.totals.damage;
        fight = { stage: w.stage.index, build: [...hero.buildOrder], dps: 0, won: false };
      }
      else if (ev.type === 'boss-dead') {
        bossSeconds.push(w.time - bossStart);
        endFight(true);
      }
    }
    if (w.stage.index !== stage) closeStage();
  }
  endFight(false);
  closeStage();
  samples.sort((a, b) => a - b);
  return {
    classId: job.classId, seed: job.seed, outcome: w.outcome ?? 'timeout', stage: w.stage.index, seconds: w.time,
    stageSeconds, bossSeconds, levels, dps, hurt, taken: hero.totals.taken, hurtBy: hurtBy(hero),
    killedBy: w.outcome === 'defeat' ? `s${w.stage.index + 1} ${w.killedBy ?? 'hazard'}${w.stage.phase === 'boss' ? ' (boss)' : ''}` : '',
    kills: hero.totals.kills, stardust: hero.totals.stardust, build: hero.buildOrder, fights,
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

/**
 * Ridge regression over boss fights: log DPS and winning, against stacks of each card, inside each class and stage.
 * Random drafts make the picks independent of how the run was going.
 */
function rankCards(rs: Result[]): void {
  const rows = rs.flatMap((r) => r.fights.map((f) => ({ ...f, cell: `${r.classId}${f.stage}` })));
  const ids = [...new Set(rows.flatMap((r) => r.build))].sort();
  const n = ids.length;
  const x = rows.map((r) => ids.map((id) => r.build.filter((b) => b === id).length));
  const ys = [rows.map((r) => Math.log(Math.max(1, r.dps))), rows.map((r) => (r.won ? 1 : 0))];
  for (const cell of new Set(rows.map((r) => r.cell))) {
    const at = rows.flatMap((r, i) => (r.cell === cell ? [i] : []));
    for (const y of ys) {
      const m = mean(at.map((i) => y[i]));
      for (const i of at) y[i] -= m;
    }
    for (let k = 0; k < n; k += 1) {
      const m = mean(at.map((i) => x[i][k]));
      for (const i of at) x[i][k] -= m;
    }
  }
  // Solve (X'X + ridge) b = X'y for both outcomes by Gauss-Jordan.
  const a = ids.map((_, i) => [
    ...ids.map((__, j) => x.reduce((sum, row) => sum + row[i] * row[j], i === j ? 4 : 0)),
    ...ys.map((y) => x.reduce((sum, row, k) => sum + row[i] * y[k], 0))
  ]);
  for (let c = 0; c < n; c += 1) {
    const pivot = a[c][c];
    for (let j = c; j < n + 2; j += 1) a[c][j] /= pivot;
    for (let i = 0; i < n; i += 1) {
      const f = a[i][c];
      if (i === c || f === 0) continue;
      for (let j = c; j < n + 2; j += 1) a[i][j] -= f * a[c][j];
    }
  }
  const table = ids.map((card, i) => ({
    card, seen: rows.filter((r) => r.build.includes(card)).length, 'dps %': Math.round((Math.exp(a[i][n]) - 1) * 100),
    'boss win pts': Math.round(a[i][n + 1] * 100)
  }));
  table.sort((p, q) => p['dps %'] + 1.5 * p['boss win pts'] - q['dps %'] - 1.5 * q['boss win pts']);
  console.log(`cards, weakest first (${rows.length} boss fights)`);
  console.table(table);
}

async function main(): Promise<void> {
  const runs = Number(option('runs', '12'));
  const classes = option('class', CLASS_IDS.join(',')).split(',') as ClassId[];
  const first = Number(option('seed', '1'));
  const jobs: Job[] = classes.flatMap((classId) =>
    Array.from({ length: runs }, (_, i) => ({
      seed: first + i * 101, classId, night: Number(option('night', '1')), players: Number(option('players', '1')),
      skill: option('skill', 'decent') as Skill, ranks: Number(option('ranks', '0')),
      random: process.argv.includes('--cards')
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
  if (process.argv.includes('--cards')) rankCards(results);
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
