import { MAT, Sculpt, type Rig, type V3 } from '../kit';
import { BRONZE, eye, fringe, INK, LEATHER, limb, rules } from '../parts';

const FUR = 0x3d3a63;
const FUR_DARK = 0x2a2848;
const FUR_LIGHT = 0x524d80;
const SKIN = 0x6a3566;
const SKIN_DARK = 0x482749;
const BONE = 0x34315a;
const SCARF = 0x7a3fb0;

/** Vesper, the Shade. Modelled hovering a little above the ground. */
export function buildBat(): Rig {
  const s = new Sculpt(37);
  s.bone('body', 'root', [0, 13, 0]);
  s.loft([
    { p: [-1, 6, 0], r: [2.2, 2.4] }, { p: [-0.5, 8.5, 0], r: [4.6, 4.8], spin: 0.5 }, { p: [0, 13, 0], r: [5.8, 6] },
    { p: [0.2, 17.5, 0], r: [5.4, 6], spin: 0.5 }, { p: [0.4, 20.5, 0], r: [3.6, 4] }
  ], rules(FUR, [(f) => f.nx > 0.5, FUR_LIGHT], [(f) => f.ny < -0.3, FUR_DARK]), { axis: 'y', n: 8 });
  s.band([-0.4, 9.6, 0], [5.7, 5.9], 2, 1, LEATHER, { n: 8 });
  s.place({ at: [5.1, 9.6, 0], rot: [0, Math.PI / 2, 0] }, () => s.plate([[-1.6, -1.5], [1.6, -1.5], [1.6, 1.5], [-1.6, 1.5]], 0.9, BRONZE, { bevel: 0.25 }));
  s.sides((x) => {
    s.bone(`leg${x}`, 'body', [0, 7, 2.6]);
    limb(s, [[0, 8, 2.6], [1.6, 4.4, 3.2], [0.6, 1.8, 3.2]], [2, 1.3, 0.9], FUR_DARK, 5);
    for (const a of [-0.4, 0.4]) limb(s, [[0.4, 1.8, 3.2], [2.2, 0.8, 3.2 + a * 3], [3.2, -0.6, 3.2 + a * 4]], [0.7, 0.55, 0.05], FUR_DARK, 4);
  });

  s.bone('scarf', 'body', [-4, 19, 1]);
  s.place({ at: [-4, 19.6, 2], rot: [0.3, 0.25, 0.1] }, () => s.leaf([[0.5, 1.8], [0.5, -1.8], [-7, -3.4], [-14, -1.4], [-12, -4.4], [-17, -5.4], [-13.4, 1.2], [-6, 2.2]], 0.9, rules(SCARF, [(f) => f.x < -9, 0x5e2f8c])));

  s.bone('head', 'body', [0.6, 20, 0]);
  s.loft([
    { p: [0.6, 18.6, 0], r: [4.4, 4.6] }, { p: [1, 21, 0], r: [8, 8.6], spin: 0.5 }, { p: [0.8, 25.2, 0], r: [8.6, 9.6] },
    { p: [0.2, 29.6, 0], r: [7, 8], spin: 0.5 }, { p: [-0.4, 32.4, 0], r: [3.4, 3.8] }, { p: [-0.6, 33, 0], r: [0, 0] }
  ], rules(FUR, [(f) => f.nx > 0.35 && f.y > 26 && Math.abs(f.z) < 5, FUR_LIGHT], [(f) => f.nx > 0.4 && f.y < 24, FUR_DARK], [(f) => f.ny > 0.75, FUR_LIGHT]), { axis: 'y', n: 9, rough: 0.03 });
  // Snout with a leaf nose and two fangs.
  s.loft([{ p: [7, 22.6, 0], r: [2.4, 3.2] }, { p: [10.4, 22.2, 0], r: [1.5, 1.9] }, { p: [11.2, 22.4, 0], r: [0, 0] }], FUR_LIGHT, { axis: 'x', n: 6, capStart: false });
  s.place({ at: [10.2, 23, 0], rot: [0, Math.PI / 2, 0] }, () => s.plate([[-1, 0], [1, 0], [0, 2.2]], 0.7, SKIN));
  s.sides(() => {
    eye(s, {
      at: [7.6, 25.8, 3.9], yaw: 0.5, pitch: 0.12, size: [2.9, 2.5], white: 0xff9248, whiteMat: MAT.glow, pupil: INK, scowl: 1,
      gaze: [0.2, 0.62], look: [0.2, -0.15], brow: FUR_DARK
    });
    limb(s, [[8.6, 21.4, 1.3], [9, 19.2, 1.2]], [0.6, 0.02], 0xf2e8d8, 4);
  });
  fringe(s, [0.4, 20.6, 0], [6, 6.4], [8.4, 8.6], 4.4, 8, SCARF);
  s.band([0.4, 20, 0], [7, 7.4], 3, 2, rules(SCARF, [(f) => f.ny > 0.4, 0x9355cc]), { n: 8 });
  s.gem([8.3, 18.4, 0], 1.5, 1.9, 0xffffff, { mat: MAT.psi });

  s.sides((x) => {
    s.bone(`ear${x}`, 'head', [-0.4, 30, 5]);
    s.place({ at: [-0.6, 29.6, 5], rot: [0.42, 0.95, 0.06] }, () => {
      s.leaf([[-3.6, 0], [3.4, -0.6], [4, 5], [0.6, 14.5], [-3.6, 6]], 1.4, rules(FUR, [(f) => f.nz > 0, SKIN]), { mid: [0, 4] });
    });
  });

  // Two-joint wings: arm + inner membrane, then hand + outer membrane.
  s.sides((x) => {
    const shoulder: V3 = [-2.4, 18, 4.5];
    const wrist: V3 = [-4.4, 27, 17.5];
    const elbowSkin: V3 = [-4.6, 9, 6];
    const mid: V3 = [-7.6, 10.4, 16];
    s.bone(`wing${x}`, 'body', shoulder);
    limb(s, [shoulder, [-3, 21.8, 11.5], wrist], [1.7, 1.3, 1.5], BONE, 5);
    s.sheet([shoulder, [-3, 21.8, 11.5], wrist], [elbowSkin, [-6.6, 12.8, 11], mid], SKIN, SKIN_DARK);
    limb(s, [wrist, [-6.4, 18, 17.4], mid], [1, 0.75, 0.15], BONE, 4);
    s.bone(`tip${x}`, `wing${x}`, wrist);
    const end: V3 = [-9, 21.5, 34];
    limb(s, [wrist, [-5.4, 27.4, 25], end], [1.3, 1, 0.1], BONE, 5);
    limb(s, [wrist, [-3.8, 30.4, 18.6]], [0.9, 0.05], 0x8a80a8, 4);
    s.sheet([wrist, [-5.4, 27.4, 25], end], [mid, [-8.6, 14.8, 21], [-10, 12.6, 25.4]], SKIN, SKIN_DARK);
    s.sheet([end, end], [[-10, 12.6, 25.4], [-9.6, 17.2, 29]], SKIN, SKIN_DARK);
    limb(s, [wrist, [-7.4, 20, 21.6], [-10, 12.6, 25.4]], [0.9, 0.7, 0.1], BONE, 4);
  });
  return s.finish();
}
