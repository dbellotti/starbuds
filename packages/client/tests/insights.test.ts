import assert from 'node:assert/strict';
import { test } from 'node:test';

import { rate, report, type Row } from '../../../scripts/insights-report.mts';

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

test('no players yet is a report, not a crash', () => {
  assert.match(report([]), /nothing yet/);
});
