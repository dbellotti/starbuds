import { MAT, Sculpt, type Rig } from '../kit';
import { BRONZE, BRONZE_LIGHT, eye, INK, LEATHER, limb, rules } from '../parts';

const SCALE = 0x397c33;
const SCALE_LIGHT = 0x559a38;
const SCALE_DARK = 0x246035;
const BELLY = 0xdcbb52;
const BELLY_DARK = 0xb8963c;

/** Marrow, the Warden. */
export function buildSnake(): Rig {
  const s = new Sculpt(53);
  const hide = (half: number) => rules(SCALE,
    [(f) => f.nx > 0.35 && Math.abs(f.z) < half && f.ny > -0.75, BELLY],
    [(f) => f.nx > 0.1 && Math.abs(f.z) < half * 0.8, BELLY_DARK],
    [(f) => f.nx < -0.55, SCALE_DARK], [(f) => f.ny > 0.45, SCALE_LIGHT]);

  s.bone('base', 'root', [0, 4, 0]);
  s.loft([
    { p: [-8, 4.6, 0], r: [4.6, 5.4] }, { p: [-2, 5.6, 0], r: [5.6, 7.6] }, { p: [4.5, 7, 0], r: [6.6, 8.2] }, { p: [6.4, 11.6, 0], r: [6.2, 7.8] }
  ], hide(5.2), { n: 9 });
  s.bone('body', 'base', [5, 11, 0]);
  s.loft([
    { p: [7, 8, 0], r: [5.6, 7.4] }, { p: [6, 12.5, 0], r: [5.8, 7.4] }, { p: [3, 17, 0], r: [5.4, 7] }, { p: [0.4, 21, 0], r: [5.2, 7] }
  ], hide(4.8), { n: 9 });
  s.bone('chest', 'body', [1.6, 19, 0]);
  s.loft([
    { p: [2, 18, 0], r: [5.2, 7] }, { p: [0.2, 22, 0], r: [5.4, 7.8] }, { p: [-1.6, 27, 0], r: [4, 8.4] }, { p: [-2, 31, 0], r: [3.5, 8.8] }, { p: [-1.4, 35.5, 0], r: [3.4, 6.4] }
  ], hide(4.2), { n: 9 });
  // Bronze harness with the lime chest gem.
  s.place({ at: [0.2, 22.5, 0], rot: [0, 0, 0.36] }, () => s.band([0, 0, 0], [6.4, 8.6], 3, 1.2, rules(BRONZE, [(f) => f.ny > 0.5, BRONZE_LIGHT]), { n: 9 }));
  s.place({ at: [5, 24.4, 0], rot: [0, Math.PI / 2, 0] }, () => s.place({ rot: [-0.35, 0, 0] }, () => {
    const hex = (r: number) => Array.from({ length: 8 }, (_, i) => [Math.cos((i + 0.5) * Math.PI / 4) * r, Math.sin((i + 0.5) * Math.PI / 4) * r] as const);
    s.plate(hex(4), 1.6, BRONZE, { bevel: 0.2, face: BRONZE_LIGHT });
    s.place({ at: [0, 0, 1.4] }, () => s.plate(hex(2.3), 1.3, 0xffffff, { mat: MAT.psi, bevel: 0.45 }));
  }));
  s.sides((x) => {
    s.place({ at: [-0.6, 25.2, 8.4], rot: [0.5, 0, 0] }, () => s.loft([
      { p: [0, -1.8, 0], r: [4.8, 4.2] }, { p: [0, 0, 0], r: [5.5, 5] }, { p: [0, 0.9, 0], r: [4.6, 4.2] }, { p: [0, 3.2, 0], r: [2.8, 2.6], spin: 0.5 }, { p: [0, 4.2, 0], r: [0, 0] }
    ], rules(SCALE_LIGHT, [(f) => f.y < 0.7, BRONZE], [(f) => f.y > 2.6, SCALE]), { axis: 'y', n: 7 }));
    s.bone(`arm${x}`, 'chest', [-0.4, 23.6, 9.4]);
    limb(s, [[-0.4, 23.6, 9.4], [0.4, 18, 13]], [2.4, 2], SCALE, 6);
    limb(s, [[0.4, 18.2, 12.8], [6.2, 15.6, 14]], [2.1, 1.7], SCALE_LIGHT, 6);
    s.place({ at: [3.4, 16.8, 13.4], rot: [0, 0, -1.95] }, () => s.band([0, 0, 0], [2.8, 2.8], 2.8, 0.9, LEATHER, { n: 6 }));
    s.ball([7.4, 15.2, 14.2], [2.2, 1.8, 2], SCALE_LIGHT, { rows: 3, n: 5 });
    for (const a of [-0.5, 0.1, 0.7]) limb(s, [[8.4, 15.2, 14.2 + a * 2], [11.2, 14.4, 14.2 + a * 3.4], [12, 12.6, 14.2 + a * 3.6]], [0.9, 0.8, 0.05], SCALE_LIGHT, 4);
  });

  s.bone('head', 'chest', [-0.8, 34.6, 0]);
  s.loft([
    { p: [-4, 33.6, 0], r: [1.6, 4.4] }, { p: [2, 33, 0], r: [1.9, 6.4] }, { p: [8, 33, 0], r: [1.6, 5] }, { p: [13, 33.6, 0], r: [0.9, 2.8] }
  ], rules(BELLY, [(f) => f.ny < -0.6, BELLY_DARK]), { axis: 'x', n: 7, spin: 0.5 });
  s.loft([
    { p: [-7.5, 35.6, 0], r: [2.4, 3.4] }, { p: [-4, 36.6, 0], r: [3.6, 6.6], spin: 0.5 }, { p: [1.5, 37.2, 0], r: [3.9, 7.6] },
    { p: [7, 36.4, 0], r: [3, 6.2], spin: 0.5 }, { p: [12, 35.8, 0], r: [2.1, 4.2] }, { p: [14.6, 35.2, 0], r: [1.1, 2.4] }
  ], rules(SCALE_LIGHT, [(f) => f.ny > 0.8 && f.x < 4, 0x66aa40], [(f) => f.ny < 0.1 && f.x < 2, SCALE]), { axis: 'x', n: 9, rough: 0.03 });
  s.sides(() => {
    eye(s, {
      at: [6, 38, 4.9], yaw: 0.72, pitch: 0.62, size: [3.6, 3], white: 0xffd52e, whiteMat: MAT.glow, pupil: INK, scowl: 0.9,
      gaze: [0.2, 0.85], look: [0.1, -0.1], brow: SCALE_DARK
    });
    s.ball([14.2, 35.9, 1.1], [0.45, 0.4, 0.4], INK, { rows: 2, n: 4, vary: 0 });
  });
  s.bone('tongue', 'head', [13, 34, 0]);
  limb(s, [[12, 34.2, 0], [17, 33.4, 0]], [0.6, 0.5], 0xb03a4e, 4);
  s.sides(() => limb(s, [[16.8, 33.4, 0], [20, 32.2, 1.5]], [0.5, 0.03], 0xb03a4e, 4));

  const coil = rules(SCALE, [(f) => f.ny > 0.5, SCALE_LIGHT], [(f) => f.ny < -0.3, BELLY_DARK], [(f) => f.nx < -0.6, SCALE_DARK]);
  s.bone('tail1', 'base', [-5, 4, 0]);
  s.loft([{ p: [-3, 5, 0], r: [5, 5.6] }, { p: [-9, 4.6, 1.5], r: [4.6, 5.2] }, { p: [-14.5, 4.2, 4], r: [4.1, 4.6] }, { p: [-17.6, 4, 4.8], r: [3.2, 3.6] }], coil, { n: 7 });
  s.bone('tail2', 'tail1', [-16, 4, 4.5]);
  s.loft([{ p: [-14, 4.2, 3.9], r: [3.4, 3.9] }, { p: [-19.5, 3.9, 4.8], r: [3.6, 4] }, { p: [-24.5, 3.6, 1.8], r: [3, 3.3] }, { p: [-26.6, 3.5, -0.6], r: [2, 2.2] }], coil, { n: 7 });
  s.bone('tail3', 'tail2', [-26, 3.4, 0]);
  s.loft([{ p: [-24, 3.5, 2], r: [2.4, 2.7] }, { p: [-26, 3.4, 0], r: [2.7, 2.9] }, { p: [-28.4, 3.4, -3], r: [2.1, 2.2] }, { p: [-30.4, 5.4, -6], r: [1.6, 1.6] }, { p: [-30, 9.4, -7.4], r: [0, 0] }], coil, { n: 6 });
  return s.finish();
}
