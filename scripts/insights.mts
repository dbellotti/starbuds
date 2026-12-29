/**
 * What real players are doing, from the play statistics in PostHog.
 *   npm run insights -- [--days 30] [--build 2026-01-31T12:00]    only clients built at or after that time (UTC)
 *   npm run insights -- --makers      only browsers marked with ?room=MINE, which are otherwise left out
 *   npm run insights -- --file rows.json                          a saved copy, from --save rows.json
 * Needs a personal API key that may only read queries (scope query:read), in POSTHOG_API_KEY. A cloud session whose
 * environment holds the key as a network secret needs nothing here.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

import { report, type Row } from './insights-report.mts';

const PROJECT = '850980';
const PAGE = 5000;
const EVENTS = ['game_opened', 'run_started', 'stage_ended', 'card_chosen', 'run_ended', 'run_rated'];

function option(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

type Raw = [uuid: string, event: string, at: string, who: string, properties: string | Record<string, unknown>];

/** Always a fresh answer: PostHog otherwise repeats a recent one, without the runs since.
 * curl, because it follows the proxy settings of wherever this runs. The key travels on stdin, out of the process list. */
function query(sql: string): Raw[] {
  const key = process.env.POSTHOG_API_KEY;
  const config = [
    `url = "https://us.posthog.com/api/projects/${PROJECT}/query/"`, 'header = "Content-Type: application/json"',
    ...(key ? [`header = "Authorization: Bearer ${key}"`] : []), `data = ${JSON.stringify(JSON.stringify({ query: { kind: 'HogQLQuery', query: sql }, refresh: 'force_blocking' }))}`
  ].join('\n');
  const text = execFileSync('curl', ['-sS', '--max-time', '50', '--config', '-'], { input: config, encoding: 'utf8', maxBuffer: 1 << 28 });
  let body: { results?: Raw[]; detail?: string };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    throw new Error(`PostHog did not answer with JSON: ${text.slice(0, 200)}`);
  }
  if (!body.results) throw new Error(`PostHog refused: ${body.detail ?? text.slice(0, 200)}`);
  return body.results;
}

function download(days: number): Row[] {
  const rows = new Map<string, Row>();
  let from = `now() - INTERVAL ${days} DAY`;
  for (;;) {
    const page = query(
      `SELECT uuid, event, toString(toTimeZone(timestamp, 'UTC')), distinct_id, properties FROM events WHERE event IN (${EVENTS.map((e) => `'${e}'`).join(', ')}) `
      + `AND timestamp >= ${from} ORDER BY timestamp ASC LIMIT ${PAGE}`
    );
    const before = rows.size;
    for (const [uuid, event, at, who, p] of page) {
      rows.set(uuid, { event, who, at: Date.parse(`${at.replace(' ', 'T')}Z`), p: typeof p === 'string' ? JSON.parse(p) as Row['p'] : p });
    }
    if (page.length < PAGE || rows.size === before) return [...rows.values()];
    from = `toDateTime64('${page[page.length - 1][2]}', 6, 'UTC')`;
  }
}

const file = option('file');
const days = Math.max(1, Math.floor(Number(option('days') ?? 30)) || 30);
let rows = file ? JSON.parse(readFileSync(file, 'utf8')) as Row[] : download(days);
const save = option('save');
if (save) writeFileSync(save, JSON.stringify(rows));
const build = option('build');
if (build) rows = rows.filter((r) => String(r.p.build_date ?? '') >= build);
// The last word counts: a browser can be unmarked again.
const marks = new Map<string, boolean>();
for (const r of [...rows].sort((a, b) => a.at - b.at)) if (r.event === 'game_opened') marks.set(r.who, r.p.maker === true);
const makers = [...marks.values()].filter(Boolean).length;
const only = process.argv.includes('--makers');
rows = rows.filter((r) => (marks.get(r.who) === true) === only);
console.log(only ? `Only the ${makers} browsers of people who make the game.` : `Left out: ${makers} browsers of people who make the game.`);
console.log(`${rows.length} events${file ? '' : ` in ${days} days`}${build ? `, built ${build} or later` : ''}\n`);
console.log(report(rows));
