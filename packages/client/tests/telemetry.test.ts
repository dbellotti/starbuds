import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyProfile, type Draft, type RoomState } from '@starbuds/shared';

import { payload, Telemetry } from '../src/telemetry';

type Sent = Record<string, unknown> & { event: string };

const STAGES = [
  { stage: 0, cleared: true, huntSeconds: 100, bossSeconds: 30, bossLeft: 0, level: 5, damage: 700, taken: 20, downs: 0, hurtBy: { crow: 20 } },
  { stage: 1, cleared: false, huntSeconds: 40, bossSeconds: 12, bossLeft: 0.413, level: 7, damage: 200, taken: 68, downs: 2, hurtBy: { crow: 8, 'fox:claw': 60 } }
];
const profile = { ...emptyProfile(), ranks: { grain: 2, spite: 1 } };
const draft: Draft = { id: 9, kind: 'mutation', rerolls: 1, cards: ['twitch', 'moss-coat', 'third-eye'].map((id) => ({ id, kind: 'mutation', rarity: 'common' })) };
const player = (id: number, name: string): object => ({ id, name, classId: id === 1 ? 'hen' : 'bat', ready: true, connected: true, isHost: id === 1, build: ['hen.storm.1'] });
const room = (phase: RoomState['phase'], over: object = {}): RoomState => ({
  code: 'MOTH', phase, solo: false, together: false, night: 2, players: [player(1, 'Secret Sam'), player(2, 'Hidden Hal')], summary: null, ...over
}) as unknown as RoomState;
const summary = (over: object = {}): object => ({
  summary: {
    victory: false, abandoned: false, seconds: 60, stage: 1, night: 2, killedBy: 'crow',
    players: [{ id: 1, name: 'Secret Sam', classId: 'hen', level: 7, kills: 31, damage: 900, damageTaken: 88, revives: 0, build: ['hen.storm.1', 'twitch'], stages: STAGES }], ...over
  }
});

function rig(): { t: Telemetry; sent: Sent[]; clock: { at: number } } {
  const clock = { at: 0 };
  const sent: Sent[] = [];
  return { sent, clock, t: new Telemetry((event, fields) => sent.push({ event, ...fields }), () => ({ phone: true }), () => clock.at) };
}

test('a run is one start and one end, with where, how and how smoothly', () => {
  const { t, sent } = rig();
  t.room(room('lobby'), 1, profile);
  t.room(room('playing'), 1, profile);
  t.room(room('playing'), 1, profile);
  for (let i = 0; i < 90; i++) t.frame(i < 60 ? 1 / 60 : 1 / 20, 0, 'hunt', 3, i < 60);
  t.reconnecting();
  t.failed();
  t.failed();
  t.room(room('summary', summary()), 1, profile);
  t.room(room('summary', summary()), 1, profile);
  t.ended('closed');
  assert.deepEqual(sent.map((s) => s.event), ['run_started', 'stage_ended', 'stage_ended', 'run_ended']);
  const { event: _, run_id: id, ...end } = sent[3];
  assert.ok(sent.every((s) => s.run_id === id));
  assert.deepEqual(end, {
    phone: true, hero: 'hen', mode: 'co-op', together: false, players: 2, host: true, night: 2, run_this_visit: 1, result: 'died', stage: 2, level: 7,
    seconds: 3, fps: 36, slow_frames_percent: 33, frozen_seconds: 1, reconnects: 1, errors: 2, killed_by: 'crow', kills: 31, silo: 3, phase: 'hunt',
    build: ['hen.storm.1', 'twitch'], damage: 900, damage_taken: 88, revives: 0
  });
  assert.deepEqual([sent[1].boss_left_percent, sent[2].boss_left_percent], [0, 42]);
  assert.deepEqual([sent[2].stage, sent[2].cleared, sent[2].worst, sent[2].downs, sent[2].hunt_seconds], [2, false, 'fox:claw', 2, 40]);
});

test('winning, giving up, leaving, losing the line and closing the tab are told apart', () => {
  const { t, sent } = rig();
  const start = (): void => t.room(room('playing'), 1, profile);
  start();
  t.room(room('summary', summary({ victory: true, killedBy: null })), 1, profile);
  start();
  t.room(room('summary', summary()), 1, profile);
  start();
  t.room(room('lobby'), 1, profile);
  start();
  t.room(room('summary', summary({ abandoned: true })), 1, profile);
  for (const how of ['disconnected', 'closed'] as const) {
    start();
    t.ended(how);
  }
  const ends = sent.filter((s) => s.event === 'run_ended');
  assert.deepEqual(ends.map((s) => s.result), ['won', 'died', 'left', 'left', 'disconnected', 'closed']);
  assert.equal(ends[3].killed_by, null);
  assert.equal(sent.filter((s) => s.event === 'run_started').at(-1)?.run_this_visit, 6);
});

test('no name or room code ever goes out', () => {
  const { t, sent } = rig();
  t.opened(true);
  t.room(room('playing'), 1, profile);
  t.offered(draft);
  t.chose(9, 0);
  t.room(room('summary', summary()), 1, profile);
  t.rated('too hard');
  assert.equal(sent.length, 7);
  assert.doesNotMatch(JSON.stringify(sent), /Secret|Sam|Hidden|Hal|MOTH/);
  const body = payload('phc_x', 'abc', 'run_ended', { stage: 2 });
  assert.deepEqual(body, {
    api_key: 'phc_x', event: 'run_ended', distinct_id: 'abc',
    properties: { stage: 2, $process_person_profile: false, $geoip_disable: true, $ip: '0.0.0.0' }
  });
});

test('a card choice says what was passed over; rerolls and stale picks are told apart', () => {
  const { t, sent, clock } = rig();
  t.room(room('playing'), 1, profile);
  t.offered(draft);
  clock.at = 2.34;
  t.chose(8, 1);
  t.chose(9, null);
  t.chose(9, 1);
  t.offered({ ...draft, id: 10 });
  t.chose(10, 2);
  const chosen = sent.slice(1);
  assert.deepEqual(chosen.map((s) => [s.picked, s.rerolled, s.thought_seconds]), [[null, true, 2.3], ['third-eye', false, 0]]);
  assert.deepEqual(chosen[1].offered, ['twitch', 'moss-coat', 'third-eye']);
});

test('a run gets one verdict, and only once it is over', () => {
  const { t, sent } = rig();
  t.rated('too easy');
  t.room(room('playing'), 1, profile);
  t.rated('too easy');
  t.room(room('summary', summary()), 1, profile);
  t.rated('too hard');
  t.rated('too easy');
  const rated = sent.filter((s) => s.event === 'run_rated');
  assert.deepEqual(rated.map((s) => [s.verdict, s.hero, s.stage]), [['too hard', 'hen', 2]]);
});
