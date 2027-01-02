import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HERO_ANIMATORS } from '../src/render/creatures/anim-heroes';
import { buildBat } from '../src/render/creatures/models/bat';
import { Motion } from '../src/render/creatures/motion';
import { Pose } from '../src/render/creatures/pose';

test('Vesper\'s wings never skip when the speed changes late in a run', () => {
  const rig = buildBat();
  const wing = rig.index('wingR');
  const pose = new Pose(rig);
  let roll = 0;
  const turn = pose.turn.bind(pose);
  pose.turn = (bone, x, y, z) => {
    if (bone === wing) roll += x;
    turn(bone, x, y, z);
  };
  const animate = HERO_ANIMATORS.bat(rig);
  const m = new Motion();
  m.start(1, 0, 0, 0);
  m.clock = 600;
  m.dt = 1 / 60;
  let before: number | null = null;
  for (let i = 0; i < 240; i++) {
    m.clock += m.dt;
    // Standing, then running, then standing: eased as `advance` does it.
    m.pace += ((i % 80 < 40 ? 0 : 1) - m.pace) * (1 - Math.exp(-12 * m.dt));
    roll = 0;
    pose.reset();
    animate(pose, m);
    if (before !== null) assert.ok(Math.abs(roll - before) < 0.15, `frame ${i} jumped ${Math.abs(roll - before).toFixed(2)} rad`);
    before = roll;
  }
});
