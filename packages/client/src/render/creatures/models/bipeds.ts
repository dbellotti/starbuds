/** Upright regulars: raccoon and scarecrow. */
import { MAT, Sculpt, type Rig, type V2 } from '../kit';
import { BRONZE, eye, fringe, INK, LEATHER, LEATHER_DARK, limb, menace, rules, STEEL, strap } from '../parts';

const disc = (n: number, r: number, spin = 0): V2[] =>
  Array.from({ length: n }, (_, i) => [Math.cos(((i + spin) / n) * Math.PI * 2) * r, Math.sin(((i + spin) / n) * Math.PI * 2) * r]);

export function buildRaccoon(): Rig {
  const s = new Sculpt(307);
  const fur = 0x7d7a82, dark = 0x4a4652, pale = 0xd8d2c6, mask = 0x2a2631;
  s.bone('body', 'root', [0, 7, 0]);
  s.loft([
    { p: [-0.6, 4, 0], r: [4.4, 4.6] }, { p: [-0.4, 7, 0], r: [7, 7.2], spin: 0.5 }, { p: [0, 12, 0], r: [6.8, 7] }, { p: [0.2, 16.6, 0], r: [5, 5.4], spin: 0.5 }, { p: [0.4, 18.6, 0], r: [3.6, 4] }
  ], rules(fur, [(f) => f.nx > 0.5, pale], [(f) => f.nx < -0.4, dark]), { axis: 'y', n: 8 });
  strap(s, [0, 11, 0], [7.4, 8, 7.6], [-0.7, 0, 0], 0.3, LEATHER, 0, 9);
  // Loot sack.
  s.bone('sack', 'body', [-6, 15, 0]);
  s.loft([{ p: [-9, 5.6, 1], r: [3, 3.4] }, { p: [-10, 8.6, 1], r: [5.8, 6.2], spin: 0.5 }, { p: [-9, 13.6, 1], r: [4.9, 5.4] }, { p: [-6.8, 17, 1], r: [1.7, 1.8], spin: 0.5 }, { p: [-6.6, 19.4, 1], r: [2.8, 2.8] }],
    rules(0x8c7448, [(f) => f.ny > 0.4, 0xa38a58]), { axis: 'y', n: 7, rough: 0.09 });
  s.place({ at: [-13.6, 13, 4], rot: [0.5, 0, 0.9] }, () => s.loft([{ p: [0, 0, 0], r: [1.4, 1.4] }, { p: [0, 5, 0], r: [1.4, 1.4] }], STEEL, { axis: 'y', n: 6 }));
  s.sides((x) => {
    s.bone(`leg${x}`, 'root', [0, 6, 3.6]);
    limb(s, [[0, 6.6, 3.6], [0.4, 1.4, 4]], [2.8, 1.8], dark, 6);
    s.loft([{ p: [-1.4, 1.1, 4], r: [1.1, 1.7] }, { p: [3, 0.9, 4.4], r: [0.9, 1.9] }, { p: [4.8, 0.4, 4.6], r: [0.3, 1] }], mask, { axis: 'x', n: 5, spin: 0.5 });
  });
  s.bone('tail1', 'body', [-4, 6, -1]);
  s.loft([{ p: [-4, 5.6, -1], r: [2, 2] }, { p: [-9, 4.6, -3], r: [2.8, 2.8] }, { p: [-13, 5.4, -5], r: [3.2, 3.2] }], rules(fur, [(f) => f.x < -9, mask]), { n: 7 });
  s.bone('tail2', 'tail1', [-12.4, 5.2, -4.8]);
  s.loft([{ p: [-12.4, 5.2, -4.8], r: [3.1, 3.1] }, { p: [-16, 7.4, -6], r: [3.2, 3.2] }, { p: [-18.4, 11, -6.4], r: [2.8, 2.8] }, { p: [-19, 14.6, -6.2], r: [0, 0] }], rules(fur, [(f) => f.x < -13.2 && f.x > -15.4, pale], [(f) => f.y > 10.8, mask]), { n: 7 });

  s.bone('armR', 'body', [0.4, 15.4, 5]);
  limb(s, [[0.4, 15.4, 5], [2, 11, 8.6], [6.4, 11.6, 8.4]], [2.2, 1.7, 1.4], rules(fur, [(f) => f.x > 4.6, mask]), 5);
  s.ball([7.2, 11.8, 8.4], [1.7, 1.6, 1.6], mask, { rows: 3, n: 5 });
  s.bone('armL', 'body', [0.4, 15.4, -5]);
  limb(s, [[0.4, 15.4, -5], [3.4, 11.4, -8.4], [6.6, 11.8, -7.4]], [2.2, 1.7, 1.4], rules(fur, [(f) => f.x > 4.6, mask]), 5);
  // Bin lid: ribbed, dented, with a handle nub.
  s.place({ at: [7.4, 11.6, -7.2], rot: [0, Math.PI / 2 + 0.42, 0] }, () => {
    s.plate(disc(10, 9), 1.5, 0x6f7a80, { bevel: 0.12, face: 0x98a2a4 });
    s.place({ at: [0, 0, 1.5] }, () => s.plate(disc(10, 5.8, 0.5), 1.4, 0x7f8b90, { bevel: 0.4, face: 0xaeb6b4 }));
    s.place({ at: [0, 0, 2.7] }, () => s.plate(disc(5, 1.5), 1.6, BRONZE, { bevel: 0.2 }));
    s.place({ at: [4.4, 4.6, 1.2], rot: [0, 0, 0.7] }, () => s.plate([[-1.8, -0.5], [1.8, -0.4], [1.6, 0.5], [-1.6, 0.4]], 0.5, 0x4a5358));
  });
  s.bone('head', 'body', [0.6, 18.4, 0]);
  s.loft([
    { p: [-4.6, 21.6, 0], r: [3, 4.6] }, { p: [-1, 22.4, 0], r: [5.6, 7.6], spin: 0.5 }, { p: [4, 21.8, 0], r: [4.8, 6.4] }, { p: [7.6, 20, 0], r: [2.4, 2.8], spin: 0.5 }, { p: [11.4, 19, 0], r: [1.3, 1.4] }
  ], rules(fur, [(f) => f.x > 5.6, pale], [(f) => f.x > 1.6 && f.y < 23.6 && f.y > 19.4, mask], [(f) => f.ny < -0.3, pale], [(f) => f.ny > 0.7, 0x908d94]), { axis: 'x', n: 9 });
  s.ball([11.8, 19.5, 0], [1.1, 1, 1.2], INK, { rows: 3, n: 5, vary: 0 });
  s.sides((x) => {
    // Pale brows over the bandit mask.
    s.place({ at: [3.9, 24, 3.9], rot: [0, Math.PI / 2 - 0.65, 0] }, () => s.place({ rot: [-0.4, 0, 0] }, () => s.plate([[2.6, 0.2], [2.2, 1.6], [-2.8, 2.7], [-3, 1]], 1.2, pale, { bevel: 0.15 })));
    eye(s, { at: [5.5, 21.6, 3.7], yaw: 0.6, pitch: 0.5, size: [2.4, 2], white: 0xfff0b0, whiteMat: MAT.eye, pupil: INK, scowl: 0.8, gaze: [0.4, 0.75] });
    s.bone(`ear${x}`, 'head', [-0.6, 26.6, 5]);
    s.place({ at: [-0.6, 26, 5.2], rot: [0.5, 1, 0] }, () => s.leaf([[-2.4, 0], [2.4, 0], [2.4, 2.8], [0, 5], [-2.4, 2.8]], 1, rules(dark, [(f) => f.nz > 0.2, pale])));
  });
  s.cracks(['body', 'head'], 6, 6, 0.35);
  menace(s, 'head', [-0.4, 31, 0], 17, 2.6);
  return s.finish();
}

export function buildHusk(): Rig {
  const s = new Sculpt(331);
  const coat = 0x5b4a55, coatDark = 0x3d3340, sack = 0xb89a64, sackDark = 0x8f7348, straw = 0xd2a84e, wood = 0x6a4a38;
  s.bone('body', 'root', [0, 4, 0]);
  s.loft([{ p: [0, -2, 0], r: [1.2, 1.2] }, { p: [0, 12, 0], r: [1.5, 1.5] }], wood, { axis: 'y', n: 5 });
  s.loft([
    { p: [0, 7, 0], r: [8.4, 9.4] }, { p: [0, 12, 0], r: [6.6, 7.6], spin: 0.5 }, { p: [0, 19, 0], r: [5.4, 6.6] }, { p: [0, 26, 0], r: [5.4, 8.4], spin: 0.5 }, { p: [0, 29.4, 0], r: [3.4, 4.6] }
  ], rules(coat, [(f) => f.nx > 0.7 && f.y > 14, 0x6e5a5e], [(f) => f.nx < -0.4 || f.ny < -0.3, coatDark]), { axis: 'y', n: 9, rough: 0.06 });
  fringe(s, [0, 8, 0], [8.2, 9.2], [9.4, 10.6], 5.4, 9, rules(coatDark), 0.5);
  s.band([0, 15.4, 0], [6.9, 7.9], 1.6, 0.9, 0xb0894e, { n: 9 });
  // Patches and straw stuffing.
  s.place({ at: [5.6, 21, 2.4], rot: [0, Math.PI / 2 - 0.3, 0.2] }, () => s.plate([[-1.8, -1.8], [1.9, -1.6], [1.7, 1.8], [-1.6, 1.7]], 0.7, 0x8a4a3a));
  s.place({ at: [7, 10.4, -2.6], rot: [0, Math.PI / 2 + 0.3, -0.15] }, () => s.plate([[-1.9, -1.6], [1.7, -1.8], [1.8, 1.6], [-1.7, 1.9]], 0.7, 0x4f6a4e));
  fringe(s, [0, 30.6, 0], [4, 4.6], [8.4, 9.4], 3.4, 10, straw);
  s.sides((x) => {
    s.bone(`arm${x}`, 'body', [0, 26.5, 6.4]);
    limb(s, [[0, 26.5, 5], [0.6, 26.4, 12.6], [1, 24.4, 18.4]], [3, 2.7, 3.4], rules(coat, [(f) => f.ny < -0.2, coatDark]), 6);
    limb(s, [[1, 24.6, 17], [1.4, 23.4, 22.4]], [1, 0.9], wood, 4);
    // Claw of twigs and straw.
    for (const [a, l] of [[-0.8, 6], [0.3, 7.2], [0.9, 5.6], [-0.25, 7.6]].slice(0, s.coarse ? 3 : 4)) limb(s, [[1.4, 23.6, 22], [1.4 + Math.sin(a) * l * 0.6, 23 - l * 0.15, 22 + l * 0.7], [1.6 + Math.sin(a) * l, 20 - l * 0.3, 22 + l * 0.8]], [0.9, 0.65, 0.05], a > 0 ? wood : straw, 4);
    fringe(s, [1, 23.6, 18.8], [2.4, 1.4], [4.2, 3.4], 4.2, 5, straw);
  });
  s.bone('head', 'body', [0, 30, 0]);
  s.loft([
    { p: [0.4, 28.6, 0], r: [3, 3.2] }, { p: [1, 31.4, 0], r: [6.6, 6.8], spin: 0.5 }, { p: [0.8, 36, 0], r: [7.4, 7.6] }, { p: [0, 41, 0], r: [5.6, 5.8], spin: 0.5 }
  ], rules(sack, [(f) => f.nx < -0.2 || f.ny < -0.2, sackDark]), { axis: 'y', n: 8, rough: 0.05, spin: 0.5 });
  s.sides(() => s.place({ at: [7.2, 35.4, 3.1], rot: [0, Math.PI / 2 - 0.35, 0], scale: [1.25, 1.25, 1] }, () => {
    s.plate([[1.7, -0.9], [1.5, 0.2], [-1.9, 1.8], [-1.6, -0.8], [0.2, -1.5]], 0.75, 0xffa53c, { mat: MAT.eye, vary: 0.2 });
    s.plate([[2.8, -1.4], [2.4, 0.9], [-2.7, 2.9], [-2.6, -1.4], [0.2, -2.7]], 0.4, INK, { vary: 0.3 });
    s.plate([[2.9, 0.3], [2.6, 1.5], [-3, 3.9], [-3.2, 2.3]], 1.5, sackDark);
  }));
  // Stitched grin.
  s.place({ at: [7.4, 32, 0], rot: [0, Math.PI / 2, 0] }, () => {
    s.plate([[-4, 1.5], [-1.4, 0], [1.4, 0], [4, 1.5], [1.6, -0.9], [-1.6, -0.9]], 0.8, 0xffa53c, { mat: MAT.eye, vary: 0.2 });
    for (const x of [-2.4, -0.8, 0.8, 2.4]) s.place({ at: [x, -0.2, 0.7] }, () => s.plate([[-0.25, -1.3], [0.25, -1.3], [0.25, 1.3], [-0.25, 1.3]], 0.4, INK, { vary: 0 }));
  });
  // Broad, broken-brimmed hat.
  // It sits on the back of the head, so the stitched face stays in view from above.
  s.place({ at: [-2.4, 40, 0], rot: [0, 0, 0.5] }, () => s.place({ at: [0, -40, 0] }, () => {
  s.loft([
    { p: [0.2, 39.4, 0], r: [10.2, 11.6] }, { p: [0.1, 40.6, 0], r: [9.6, 11] }, { p: [0, 41.6, 0], r: [6.6, 6.8], spin: 0.5 }, { p: [-0.8, 47, 0], r: [4.6, 4.8] }, { p: [-3.4, 52, 0.6], r: [2.4, 2.6], spin: 0.5 }, { p: [-6.6, 54, 1], r: [0, 0] }
  ], rules(0x7c5b38, [(f) => f.y > 42.6, 0x946e44], [(f) => f.ny < -0.2, LEATHER_DARK]), { axis: 'y', n: 10, rough: 0.09 });
  s.band([-0.1, 42.8, 0], [6.9, 7.1], 2, 1, 0x9c3f33, { n: 9 });
  }));
  s.cracks(['body', 'head'], 8, 7, 0.4);
  menace(s, 'head', [-1, 47, 0], 24, 3.4);
  return s.finish();
}
