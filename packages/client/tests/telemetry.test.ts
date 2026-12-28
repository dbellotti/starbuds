import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RoomState } from '@starbuds/shared';

import { payload, Telemetry } from '../src/telemetry';

type Sent = Record<string, unknown> & { event: string };

const player = (id: number, name: string): object => ({ id, name, classId: id === 1 ? 'hen' : 'bat', ready: true, connected: true, isHost: id === 1 });
const room = (phase: RoomState['phase'], over: object = {}): RoomState => ({
  code: 'MOTH', phase, solo: false, night: 2, players: [player(1, 'Secret Sam'), player(2, 'Hidden Hal')], summary: null, ...over
}) as unknown as RoomState;
const summary = (over: object = {}): object => ({
  summary: {
    victory: false, seconds: 60, stage: 1, night: 2, killedBy: 'crow',
    players: [{ id: 1, name: 'Secret Sam', classId: 'hen', level: 7, kills: 31 }], ...over
  }
});

function rig(): { t: Telemetry; sent: Sent[] } {
  const sent: Sent[] = [];
  return { sent, t: new Telemetry((event, fields) => sent.push({ event, ...fields }), () => ({ phone: true })) };
}

test('a run is one start and one end, with where, how and how smoothly', () => {
  const { t, sent } = rig();
  t.room(room('lobby'), 1);
  t.room(room('playing'), 1);
  t.room(room('playing'), 1);
  for (let i = 0; i < 90; i++) t.frame(i < 60 ? 1 / 60 : 1 / 20, 0, 3);
  t.room(room('summary', summary()), 1);
  t.room(room('summary', summary()), 1);
  t.ended('closed');
  assert.deepEqual(sent.map((s) => s.event), ['run_started', 'run_ended']);
  const { event: _, ...end } = sent[1];
  assert.deepEqual(end, {
    phone: true, hero: 'hen', mode: 'co-op', players: 2, host: true, night: 2, run_this_visit: 1, result: 'died', stage: 2, level: 7,
    seconds: 3, fps: 36, slow_frames_percent: 33, killed_by: 'crow', kills: 31
  });
});

test('winning, giving up, leaving, losing the line and closing the tab are told apart', () => {
  const { t, sent } = rig();
  const start = (): void => t.room(room('playing'), 1);
  start();
  t.room(room('summary', summary({ victory: true, killedBy: null })), 1);
  start();
  t.quit();
  t.room(room('summary', summary()), 1);
  start();
  t.room(room('summary', summary()), 1);
  start();
  t.room(room('lobby'), 1);
  for (const how of ['disconnected', 'closed'] as const) {
    start();
    t.ended(how);
  }
  const ends = sent.filter((s) => s.event === 'run_ended');
  assert.deepEqual(ends.map((s) => s.result), ['won', 'left', 'died', 'left', 'disconnected', 'closed']);
  assert.equal(ends[1].killed_by, null);
  assert.equal(sent.filter((s) => s.event === 'run_started').at(-1)?.run_this_visit, 6);
});

test('no name or room code ever goes out', () => {
  const { t, sent } = rig();
  t.opened(true);
  t.room(room('playing'), 1);
  t.room(room('summary', summary()), 1);
  assert.equal(sent.length, 3);
  assert.doesNotMatch(JSON.stringify(sent), /Secret|Sam|Hidden|Hal|MOTH/);
  const body = payload('phc_x', 'abc', 'run_ended', { stage: 2 });
  assert.deepEqual(body, {
    api_key: 'phc_x', event: 'run_ended', distinct_id: 'abc',
    properties: { stage: 2, $process_person_profile: false, $geoip_disable: true, $ip: '0.0.0.0' }
  });
});
