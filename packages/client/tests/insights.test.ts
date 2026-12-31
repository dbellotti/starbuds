import assert from 'node:assert/strict';
import { test } from 'node:test';

import { games, rate, report, type Row } from '../../../scripts/insights-report.mts';

const DAY = 86_400_000;
const run = (id: string, who: string, at: number, won: boolean, picked: string): Row[] => {
  const about = { run_id: id, hero: 'hen', mode: 'solo', night: 1, silo: 0, phone: false, detail: 'auto' };
  return [
    { event: 'run_started', at, who, p: about },
    { event: 'card_chosen', at: at + 1, who, p: { ...about, offered: ['twitch', 'moss-coat'], picked, stage: 1, thought_seconds: 2 } },
    { event: 'stage_ended', at: at + 2, who, p: { ...about, stage: 1, cleared: won, hunt_seconds: 100, boss_seconds: 40, damage: 1400, hurt_by: { crow: 30, fox: 10 } } },
    { event: 'run_ended', at: at + 2, who, p: { ...about, result: won ? 'won' : 'died', stage: 1, phase: 'boss', killed_by: won ? null : 'fox', seconds: 140, fps: 60, build: [picked] } }
  ];
};

test('rates come with honest ranges', () => {
  assert.equal(rate(0, 0), '-');
  assert.equal(rate(1, 2), '50% (9-91, n 2) ?');
  assert.equal(rate(50, 100), '50% (40-60, n 100)');
});

test('the report counts people, not events, and judges cards against passing them over', () => {
  const rows = [
    ...run('a', 'p1', 0, true, 'twitch'), ...run('b', 'p1', DAY, true, 'twitch'), ...run('c', 'p2', 0, false, 'moss-coat'),
    ...run('d', 'p3', 4 * DAY, false, 'moss-coat'), { event: 'run_rated', at: DAY, who: 'p1', p: { mode: 'solo', night: 1, verdict: 'too easy' } }
  ];
  const text = report(rows);
  assert.match(text, /started a run: 3, runs: 4/);
  assert.match(text, /second run: 33%/);
  assert.match(text, /next day: 50%.*n 2/);
  assert.match(text, /solo night 1 hen +50%/);
  assert.match(text, /crow 75%, fox 25%/);
  assert.match(text, /Twitch +50% .* +100% \(.*n 2\) \? +0% \(.*n 2\)/);
  assert.match(text, /too easy 100%/);
});

test('friends in one game count as one game, and a host who calls it off is nobody\'s loss', () => {
  const duo = (tag: string, at: number, clear: boolean, hostLeft = false): Row[] => ['host', 'guest'].flatMap((who, i) => {
    const p = { run_id: `${tag}-${who}`, hero: 'hen', mode: 'co-op', night: 1, players: 2, host: i === 0 };
    const result = hostLeft && i === 0 ? 'left' : 'died';
    const end = at + 60_000 + i * 3000;
    return [
      { event: 'run_started', at: at + i * 2000, who, p },
      { event: 'stage_ended', at: end, who, p: { ...p, stage: 1, cleared: clear, hunt_seconds: 50, boss_seconds: 20, boss_left_percent: clear ? 0 : 30, hurt_by: {} } },
      { event: 'run_ended', at: end, who, p: { ...p, result, stage: clear ? 2 : 1, phase: 'boss', killed_by: hostLeft ? null : 'fox', seconds: 60, build: [] } }
    ];
  });
  const rows = [...duo('a', 0, false), ...duo('b', 200_000, true), ...duo('c', 400_000, false, true)];
  const of = (event: string): Row[] => rows.filter((r) => r.event === event);
  assert.deepEqual(games(of('run_started'), of('run_ended')).map((g) => g.length), [2, 2, 2]);
  const text = report(rows);
  assert.match(text, /runs: 6, games: 3/);
  assert.match(text, /co-op night 1 +0% \(.*n 2\) \? +50% \(.*n 2\) .* 1$/m);
  assert.match(text, /co-op night 1 stage 1 +50% \(.*n 2\) \? +50% \(.*n 2\) \? +30 /);
});

test('someone who joined late is matched by how the game ended; two rooms at once stay two', () => {
  const start = (id: string, who: string, at: number, host: boolean): Row => ({ event: 'run_started', at, who, p: { run_id: id, mode: 'co-op', night: 1, players: 2, host } });
  const end = (id: string, who: string, at: number): Row => ({ event: 'run_ended', at, who, p: { run_id: id, night: 1, stage: 1, phase: 'boss', killed_by: 'howler' } });
  const late = games([start('a', 'p1', 0, true), start('b', 'p2', 90_000, false)], [end('a', 'p1', 200_000), end('b', 'p2', 201_000)]);
  assert.deepEqual(late.map((g) => g.length), [2]);
  assert.equal(games([start('a', 'p1', 0, true), start('b', 'p2', 1000, true)], []).length, 2);
});

test('no players yet is a report, not a crash', () => {
  assert.match(report([]), /nothing yet/);
});
