import { MAT, Sculpt, type Rig } from '../kit';
import { claw, CREAM, eye, feather, fringe, INK, LEATHER, limb, rules, strap } from '../parts';

const RUSSET = 0xb8652b;
const RUSSET_LIGHT = 0xd0833c;
const RUSSET_DARK = 0x8a4520;
const TAIL = 0x7a371c;
const RED = 0xc9302b;
const BEAK = 0xe99a2c;
const LEG = 0xd9772a;
const SASH = 0x3f8a4c;

/** Clementine, the Oracle. */
export function buildHen(): Rig {
  const s = new Sculpt(11);
  s.bone('body', 'root', [0, 8, 0]);
  s.loft([
    { p: [-0.6, 4.6, 0], r: [4.6, 4.4] },
    { p: [-0.6, 7.2, 0], r: [9.6, 9], spin: 0.5 },
    { p: [-0.4, 11.5, 0], r: [12.4, 11.2] },
    { p: [-0.2, 16, 0], r: [12.6, 11.4], spin: 0.5 },
    { p: [0.4, 20.4, 0], r: [10.2, 9.4] },
    { p: [1, 24.5, 0], r: [6.5, 6.2], spin: 0.5 }
  ], rules(RUSSET, [(f) => f.nx > 0.45 && f.y > 9, RUSSET_LIGHT], [(f) => f.y < 9 || f.nx < -0.6, RUSSET_DARK]), { axis: 'y', n: 10, rough: 0.03 });
  strap(s, [-0.3, 13.4, 0], [12.6, 10.4, 11.4], [0.72, 0, 0.06], 0.34, rules(SASH, [(f) => f.y > 0.35, 0x55a457]));

  s.bone('sash', 'body', [-6, 10, 8.5]);
  s.place({ at: [-6, 11, 9.5], rot: [0.2, 0.5, 0] }, () => {
    s.leaf([[-1.6, 0], [1.8, 0.4], [2.2, -4], [0.6, -7.5], [-1, -5.5], [-2.4, -7]], 0.9, SASH);
  });

  s.bone('tail', 'body', [-8, 17, 0]);
  const fan: Array<[number, number, number, number]> = [
    [1.18, 0, 16, 7], [0.72, 0.42, 14, 6], [0.72, -0.42, 14, 6], [0.2, 0.3, 11, 5.2], [0.2, -0.3, 11, 5.2]
  ];
  for (const [up, side, length, width] of fan) {
    s.place({ at: [-6.5, 16, side * 5], rot: [side * 0.8, Math.PI + side * 0.9, up] }, () => feather(s, length, width, 1.8, rules(TAIL, [(f) => f.x > length * 0.6, 0x93482a])));
  }

  s.sides((x) => {
    s.bone(`wing${x}`, 'body', [2, 20, 8.6]);
    // Rounded shoulder over three layered flight feathers.
    s.ball([0.6, 15.6, 9.6], [6.4, 6.2, 3.4], rules(0xc77836, [(f) => f.ny > 0.35, RUSSET_LIGHT], [(f) => f.nx < -0.5, RUSSET]), { n: 9, rows: 4 });
    const flight: Array<[number, number, number, number]> = [[14.2, 0.1, 14.5, RUSSET], [11.8, -0.12, 12.5, 0xa85a27], [9.6, -0.32, 9.5, RUSSET_DARK]];
    for (const [y, pitch, length, hex] of flight) {
      s.place({ at: [2.5, y + 2, 10.6], rot: [-0.1, Math.PI + 0.1, -pitch] }, () => feather(s, length, 6, 1.5, hex));
    }
    s.bone(`leg${x}`, 'root', [0, 7, 4.2]);
    limb(s, [[0, 8, 4.2], [-0.4, 5.5, 4.4]], [3, 1.6], RUSSET_DARK, 6);
    limb(s, [[-0.4, 6, 4.4], [0, 1, 4.6]], [1.1, 0.95], LEG, 5);
    s.place({ at: [0, 0, 4.6], rot: [0, 0.12, 0] }, () => claw(s, 3.6, LEG));
  });

  s.bone('head', 'body', [1.5, 20, 0]);
  s.loft([
    { p: [1, 19.4, 0], r: [9.8, 9.2] },
    { p: [1.6, 22.5, 0], r: [8.1, 7.7], spin: 0.5 },
    { p: [1.9, 28, 0], r: [7.3, 7.1] },
    { p: [1.9, 32.6, 0], r: [6.9, 6.8] },
    { p: [1.6, 35.8, 0], r: [4.7, 4.7], spin: 0.5 },
    { p: [1.4, 37, 0], r: [0, 0] }
  ], rules(CREAM, [(f) => f.nx < -0.5, 0xd2bf94], [(f) => f.y < 22, 0xf3e8c9]), { axis: 'y', n: 9, spin: 0.5, rough: 0.03, square: 0.15, capStart: false });
  fringe(s, [1, 19.6, 0], [9.8, 9.2], [13.8, 12.4], 5.2, 9, CREAM, 0.5);
  s.band([1.5, 33, 0], [7.5, 7.4], 2.5, 1.2, LEATHER, { n: 9, spin: 0.5, square: 0.12 });
  s.gem([9, 33.2, 0], 1.7, 2, 0xffffff, { mat: MAT.psi });
  s.sides(() => eye(s, {
    at: [7.2, 27.5, 4.3], yaw: 0.62, pitch: 0.22, size: [2.8, 3.3], white: 0xfff6e0, pupil: INK, scowl: 0.75, gaze: [0.58, 0.9],
    look: [0.3, 0], glint: true, brow: 0x9a4d22
  }));
  s.loft([
    { p: [7.4, 26.4, 0], r: [2.6, 2.7] }, { p: [10.6, 26, 0], r: [1.9, 1.8] }, { p: [14.8, 24, 0], r: [0, 0] }
  ], rules(BEAK, [(f) => f.ny < -0.2, 0xc96f22]), { axis: 'x', n: 6, capStart: false });
  s.sides(() => limb(s, [[9.2, 24.4, 0.6], [10.6, 21.4, 1.3], [10.4, 18.6, 1.2]], [1.2, 1.9, 0.8], RED, 6));

  s.bone('comb', 'head', [1.5, 36, 0]);
  limb(s, [[1.8, 35.4, 0], [2.4, 39.4, 0], [2.4, 42.4, 0]], [2.4, 2.9, 1.7], RED, 5);
  limb(s, [[-1.4, 35, 0], [-3, 38.8, 0], [-4, 40.6, 0]], [2.2, 2.6, 1.5], RED, 5);
  limb(s, [[-3.6, 33, 0], [-6.6, 35.6, 0], [-8, 36.6, 0]], [1.9, 2.1, 1.1], RED, 5);

  s.bone('flame', 'wingR', [4, 10, 15]);
  s.loft([
    { p: [4, 6.8, 15], r: [0, 0] }, { p: [4, 8.8, 15], r: [2.5, 2.5] }, { p: [3.6, 11.4, 15], r: [2.1, 2.1], spin: 0.5 },
    { p: [4.6, 14.4, 15], r: [1, 1] }, { p: [3.6, 17.8, 15], r: [0, 0] }
  ], rules(0xd8d8d8, [(f) => f.y > 12, 0xffffff]), { axis: 'y', n: 5, mat: MAT.psi });
  return s.finish();
}
