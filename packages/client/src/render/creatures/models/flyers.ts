/** Winged regulars: crow, hawk, owl, moth. */
import { MAT, Sculpt, type Paint, type Rig, type V3 } from '../kit';
import { BRONZE, claw, CREAM, eye, feather, fringe, INK, LEATHER, LEATHER_DARK, limb, menace, rules } from '../parts';

/** Spread bird wing: a rounded arm with a fan of flight feathers, two bones. Lies roughly in the ground plane. */
function birdWing(
  s: Sculpt, x: 'R' | 'L', shoulder: V3, span: number, chord: number, arm: Paint, flight: Paint, tipPaint: Paint, count: number
): void {
  const [sx, sy, sz] = shoulder;
  s.bone(`wing${x}`, 'body', shoulder);
  const elbow: V3 = [sx + chord * 0.12, sy + 0.6, sz + span * 0.45];
  limb(s, [shoulder, elbow], [chord * 0.24, chord * 0.2], arm, 5);
  for (let i = 0; i < 3; i++) {
    const t = (i + 0.4) / 3;
    s.place({ at: [sx + chord * 0.05, sy, sz + span * 0.45 * t], rot: [0, Math.PI + 0.12 + t * 0.12, -0.12] }, () =>
      s.place({ rot: [Math.PI / 2, 0, 0] }, () => feather(s, chord * 0.9, chord * 0.42, 0.55, flight)));
  }
  s.bone(`tip${x}`, `wing${x}`, elbow);
  limb(s, [elbow, [sx - chord * 0.08, sy + 0.4, sz + span * 0.78]], [chord * 0.2, chord * 0.1], arm, 5);
  if (s.coarse) count = Math.max(3, count - 2);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    s.place({ at: [sx + chord * 0.08 - t * chord * 0.12, sy + 0.1 * i, sz + span * (0.46 + 0.3 * t)], rot: [0, Math.PI + 0.3 + t * 0.95, -0.08] }, () =>
      s.place({ rot: [Math.PI / 2, 0, 0] }, () => feather(s, chord * (0.92 + 0.1 * Math.sin(t * 3)), chord * 0.36, 0.5, tipPaint)));
  }
}

export function buildCrow(): Rig {
  const s = new Sculpt(211);
  const ink = 0x33364a, sheen = 0x4a5270, dark = 0x232434, rag = 0x9c3f33;
  s.bone('body', 'root', [0, 8, 0]);
  s.loft([
    { p: [-7.4, 9, 0], r: [1.6, 2] }, { p: [-3.6, 8.4, 0], r: [3.9, 4], spin: 0.5 }, { p: [1.4, 8.8, 0], r: [4.5, 4.4] }, { p: [5, 11.2, 0], r: [3, 3.1], spin: 0.5 }
  ], rules(ink, [(f) => f.ny > 0.6, sheen], [(f) => f.ny < -0.3, dark]), { axis: 'x', n: 7 });
  s.bone('tail1', 'body', [-6.4, 9, 0]);
  for (const k of [-0.32, 0, 0.32]) s.place({ at: [-5.6, 9 - Math.abs(k), 0], rot: [0, Math.PI + k, -0.05] }, () => s.place({ rot: [Math.PI / 2, 0, 0] }, () => feather(s, 9.6, 3.4, 0.6, dark)));
  s.sides((x) => {
    birdWing(s, x, [1.6, 10.6, 3], 15.5, 8.4, ink, sheen, dark, 4);
    s.bone(`leg${x}`, 'root', [-0.4, 6, 2]);
    limb(s, [[-0.4, 6, 2], [0.4, 1, 2.3]], [0.75, 0.6], 0x5a4a44, 4);
    s.place({ at: [0.4, 0, 2.3] }, () => claw(s, 1.9, 0x5a4a44));
  });
  s.bone('head', 'body', [4.6, 11.8, 0]);
  fringe(s, [4.6, 11.6, 0], [3.3, 3.5], [5.2, 4.8], 2.9, 6, rag, 0.5);
  s.loft([{ p: [2.8, 14.2, 0], r: [2.4, 2.8] }, { p: [5.4, 14.8, 0], r: [3.6, 3.8], spin: 0.5 }, { p: [8.6, 14, 0], r: [2.5, 2.6] }], rules(ink, [(f) => f.ny > 0.5, sheen]), { axis: 'x', n: 7 });
  s.loft([{ p: [8, 14, 0], r: [1.9, 1.9] }, { p: [11.6, 13.4, 0], r: [1.2, 1.1] }, { p: [14.8, 11.6, 0], r: [0, 0] }], rules(0x8b7f6c, [(f) => f.ny < 0, 0x5f5548]), { axis: 'x', n: 5, spin: 0.5, capStart: false });
  s.sides(() => eye(s, { at: [7.3, 15.7, 2.3], yaw: 0.7, pitch: 0.5, size: [1.9, 1.6], white: 0xf5e27a, whiteMat: MAT.eye, pupil: INK, scowl: 0.9, gaze: [0.4, 0.7] }));
  for (const k of [0, 1, 2]) s.place({ at: [4.2 - k * 1.4, 17.2 - k * 0.6, 0], rot: [0, 0, 0.7 + k * 0.4] }, () => s.leaf([[-0.9, 0], [0.9, 0], [0, 3.4]], 0.6, dark));
  s.cracks(['body', 'head'], 4, 5, 0.3);
  menace(s, 'head', [5, 19.5, 0], 13, 2);
  return s.finish();
}

export function buildHawk(): Rig {
  const s = new Sculpt(223);
  const rust = 0x9c4c2c, light = 0xc0713c, dark = 0x643020, cream = 0xe4cfa2;
  s.bone('body', 'root', [0, 8, 0]);
  s.loft([
    { p: [-9, 8.4, 0], r: [2, 2.4] }, { p: [-4.5, 8, 0], r: [4.2, 4.4], spin: 0.5 }, { p: [1.6, 8, 0], r: [5, 5] }, { p: [6, 9, 0], r: [3.6, 3.8], spin: 0.5 }
  ], rules(rust, [(f) => f.ny < -0.2, cream], [(f) => f.ny > 0.6, dark]), { axis: 'x', n: 8 });
  s.bone('tail1', 'body', [-8, 8.4, 0]);
  for (const k of [-0.42, -0.14, 0.14, 0.42]) {
    s.place({ at: [-7.4, 8.6 - Math.abs(k), k * 3], rot: [0, Math.PI - k, 0] }, () => s.place({ rot: [Math.PI / 2, 0, 0] }, () => feather(s, 12, 4, 0.6, rules(light, [(f) => f.x > 9, dark], [(f) => f.x > 6.5 && f.x < 8.4, cream]))));
  }
  s.sides((x) => {
    birdWing(s, x, [2.4, 9.8, 3.6], 27, 13, dark, rust, rules(light, [(f) => f.x > (s.coarse ? 5.5 : 8.6), 0x4a2620], [(f) => f.x > 5.5, cream]), 6);
    s.bone(`leg${x}`, 'body', [-1, 5, 2.4]);
    limb(s, [[-1, 5.6, 2.4], [0.4, 2.6, 2.6]], [2, 1], cream, 5);
    s.place({ at: [0.6, 0.6, 2.6] }, () => claw(s, 2.6, 0xd9a03a));
  });
  s.bone('head', 'body', [6, 10, 0]);
  s.loft([{ p: [4.4, 10.8, 0], r: [2.8, 3.2] }, { p: [7.6, 11.6, 0], r: [3.9, 4.2], spin: 0.5 }, { p: [11, 11, 0], r: [2.9, 3] }], rules(light, [(f) => f.ny < -0.2, cream]), { axis: 'x', n: 8 });
  s.loft([{ p: [10.4, 11.2, 0], r: [2.2, 2] }, { p: [13.2, 11, 0], r: [1.7, 1.4] }, { p: [15, 9, 0], r: [0.7, 0.6] }, { p: [14.8, 7.2, 0], r: [0, 0] }], rules(0xe0a53a, [(f) => f.x > 13.4, 0x4a3a38]), { n: 5, spin: 0.5, capStart: false });
  // Aviator cap, goggles pushed up.
  s.loft([{ p: [7.8, 14.2, 0], r: [1.4, 3] }, { p: [6, 13, 0], r: [3.4, 4.7], spin: 0.5 }, { p: [4, 11.6, 0], r: [3.4, 4] }, { p: [2.4, 10.8, 0], r: [1.8, 2.4] }], rules(LEATHER_DARK, [(f) => f.ny > 0.6, LEATHER]), { axis: 'x', n: 8 });
  s.sides(() => {
    s.place({ at: [7, 15, 1.9], rot: [0, Math.PI / 2 - 0.3, 0] }, () => s.place({ rot: [-0.75, 0, 0] }, () => {
      s.plate([[-1.7, -0.9], [0, -1.7], [1.7, -0.9], [1.7, 0.9], [0, 1.7], [-1.7, 0.9]], 1.2, BRONZE, { bevel: 0.2 });
      s.place({ at: [0, 0, 1] }, () => s.plate([[-1, -0.6], [0, -1.1], [1, -0.6], [1, 0.6], [0, 1.1], [-1, 0.6]], 0.4, 0x7fb4b8));
    }));
    eye(s, { at: [10.1, 12, 2.6], yaw: 0.66, pitch: 0.45, size: [2, 1.6], white: 0xffd23a, whiteMat: MAT.eye, pupil: INK, scowl: 1, gaze: [0.4, 0.75] });
  });
  s.cracks(['body', 'wingR', 'wingL'], 6, 5, 0.35);
  menace(s, 'head', [7, 18, 0], 18, 2.5);
  return s.finish();
}

export function buildOwl(): Rig {
  const s = new Sculpt(239);
  const plume = 0x7a6552, dark = 0x54443f, pale = 0xcbb58c, shawl = 0x57476e;
  s.bone('body', 'root', [0, 6, 0]);
  s.loft([
    { p: [-0.6, 3.4, 0], r: [4.4, 5] }, { p: [-0.4, 6.6, 0], r: [8, 8.8], spin: 0.5 }, { p: [0, 12.5, 0], r: [9.4, 10.4] },
    { p: [0, 18, 0], r: [8.6, 9.8], spin: 0.5 }, { p: [0.2, 22, 0], r: [6.6, 7.6] }
  ], rules(plume, [(f) => f.nx > 0.4 && Math.abs(f.z) < 6, pale], [(f) => f.nx < -0.4, dark]), { axis: 'y', n: 9 });
  // Breast bars.
  for (const [y, x] of [[8.4, 8.8], [11.4, 9.6], [14.2, 9.5]] as const) {
    for (const z of [-3.2, 0, 3.2]) s.place({ at: [x - Math.abs(z) * 0.24, y, z], rot: [0, Math.PI / 2 - z * 0.1, 0] }, () => s.plate([[-1.2, 0.7], [0, -0.9], [1.2, 0.7]], 0.5, dark));
  }
  s.sides((x) => {
    s.bone(`wing${x}`, 'body', [0.5, 19, 8.6]);
    s.place({ at: [0, 0, 10], rot: [0.1, 0.06, 0] }, () => {
      s.leaf([[4.6, 18], [5.4, 11], [1.6, 3.4], [-0.8, 5.4], [-3.6, 2.4], [-5, 5.6], [-8, 5.4], [-6.6, 13], [-3, 19.4], [1.4, 20.6]], 2, rules(dark, [(f) => f.y > 14, plume]), { mid: [0, 13] });
    });
    s.bone(`leg${x}`, 'root', [0.6, 4, 3.4]);
    limb(s, [[0.6, 4.4, 3.4], [1, 1, 3.6]], [1.8, 1.2], pale, 5);
    s.place({ at: [1.4, 0, 3.6] }, () => claw(s, 2.7, 0xc98f3a));
  });
  s.bone('head', 'body', [0.4, 21, 0]);
  fringe(s, [0.2, 22.4, 0], [8, 9.2], [11, 12.4], 6.4, 9, shawl, 0.5);
  s.loft([
    { p: [0.2, 20.6, 0], r: [7.4, 8.6] }, { p: [0.4, 25, 0], r: [8.4, 10], spin: 0.5 }, { p: [0.2, 30, 0], r: [7.6, 9.4] }, { p: [-0.4, 33.4, 0], r: [4.6, 6], spin: 0.5 }, { p: [-0.6, 34.4, 0], r: [0, 0] }
  ], rules(plume, [(f) => f.nx < -0.3, dark], [(f) => f.ny > 0.6, dark]), { axis: 'y', n: 9 });
  s.sides(() => {
    // Hollow eye sockets: pale disc, black pit, one cold spark.
    s.place({ at: [7, 27.4, 4.2], rot: [0, Math.PI / 2 - 0.36, 0] }, () => s.place({ rot: [-0.3, 0, 0], scale: [1.08, 1.08, 1] }, () => {
      const disc = (r: number) => Array.from({ length: 9 }, (_, i) => [Math.cos((i / 9) * 6.283) * r, Math.sin((i / 9) * 6.283) * r] as const);
      s.plate(disc(4.7), 1.3, pale, { bevel: 0.12, face: 0xdcc9a0 });
      s.place({ at: [0.2, 0, 1.2] }, () => s.plate(disc(3.3), 0.3, INK, { vary: 0.3 }));
      s.place({ at: [0.6, 0, 1.5] }, () => s.plate(disc(1.45), 0.3, 0xd9f0ea, { mat: MAT.eye, vary: 0.2 }));
      s.plate([[4.6, 0.9], [4.4, 3.4], [-4.6, 6.4], [-5.2, 3.6]], 2.2, dark, { bevel: 0.15 });
    }));
    s.place({ at: [0.6, 31.4, 6.2], rot: [0.55, 0.5, 0] }, () => s.leaf([[-2, 0], [2.4, 0], [1.6, 4], [-0.8, 8.4], [-2.4, 3.6]], 1.2, dark));
  });
  s.loft([{ p: [8, 25.4, 0], r: [1.7, 1.5] }, { p: [10.4, 24, 0], r: [1, 0.9] }, { p: [10.4, 21.6, 0], r: [0, 0] }], 0xc98f3a, { n: 5, capStart: false });
  // Knucklebone necklace.
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.4;
    s.gem([Math.cos(a) * 10.4, 18.4 - Math.cos(a) * 1.4, Math.sin(a) * 10.4], 0.9, 1.8, CREAM, { n: 4 });
  }
  s.cracks(['body', 'head'], 7, 6, 0.4);
  menace(s, 'head', [0, 38, 0], 19, 3);
  return s.finish();
}

export function buildMoth(): Rig {
  const s = new Sculpt(251);
  const dust = 0xbfa676, brown = 0x7d5a42, pale = 0xe2d2a8, dark = 0x49343a;
  s.bone('body', 'root', [0, 8, 0]);
  s.loft([{ p: [-3, 8, 0], r: [3, 3.2] }, { p: [0.6, 8.4, 0], r: [4.4, 4.6], spin: 0.5 }, { p: [4.4, 8.6, 0], r: [3.6, 3.8] }], rules(pale, [(f) => f.ny < 0, dust]), { axis: 'x', n: 8, rough: 0.09 });
  fringe(s, [1.4, 8.8, 0], [4.4, 4.8], [6.6, 6.6], 3.4, 8, pale);
  // The lantern: a caged ember in the abdomen.
  s.bone('lamp', 'body', [-3, 7.6, 0]);
  s.loft([{ p: [-2.6, 7.6, 0], r: [2.6, 2.6] }, { p: [-6, 7, 0], r: [4, 4], spin: 0.5 }, { p: [-10, 6.2, 0], r: [3.4, 3.4] }, { p: [-13, 5.6, 0], r: [0, 0] }], rules(0xffb347, [(f) => f.x < -9, 0xff8a2c], [(f) => f.ny > 0.4, 0xffd27a]), { axis: 'x', n: 7, mat: MAT.eye });
  for (const [x, y, r] of [[-3.8, 7.4, 3.9], [-7.2, 6.8, 4.4], [-10.4, 6.1, 3.7]]) {
    s.place({ at: [x, y, 0], rot: [0, 0, Math.PI / 2 - 0.1] }, () => s.band([0, 0, 0], [r, r], 0.9, 0.7, dark, { n: 7 }));
  }
  s.bone('head', 'body', [4.4, 9, 0]);
  s.ball([6, 9.4, 0], [3, 2.9, 3.2], brown, { rows: 4, n: 7 });
  s.sides((x) => {
    s.ball([7.4, 9.9, 2], [1.7, 1.9, 1.6], 0xffcf5a, { rows: 3, n: 6, mat: MAT.eye });
    s.place({ at: [7.8, 11.4, 1.5], rot: [0, -0.5, 0] }, () => s.plate([[-1.6, -0.3], [1.4, -0.9], [1.4, 0.2], [-1.4, 0.9]], 1.4, dark));
    s.bone(`ear${x}`, 'head', [6.6, 11.8, 1.2]);
    s.place({ at: [6.6, 11.8, 1.4], rot: [0.55, -0.35, 0] }, () => s.leaf([[0, 0], [2.4, 2], [3.4, 5.6], [6.6, 9.4], [3, 8.6], [0.6, 4.6], [-0.8, 1]], 0.5, dark, { mid: [2.4, 5] }));
    const wing = (name: string, root: V3, pts: V3[], spot: V3, r: number) => {
      s.bone(name + x, 'body', root);
      const mid: V3 = [spot[0], spot[1] + 0.8, spot[2]];
      const under: V3 = [spot[0], spot[1] - 0.6, spot[2]];
      const paint = rules(dust, [(f) => f.x > spot[0] + 1.5, pale]);
      const all: V3[] = [root, ...pts];
      for (let i = 0; i < all.length; i++) {
        const a = all[i], b = all[(i + 1) % all.length];
        // Outer band first, then the inner panel, so the wing keeps a dark rim.
        const ia: V3 = [mid[0] + (a[0] - mid[0]) * 0.72, mid[1] + (a[1] - mid[1]) * 0.72, mid[2] + (a[2] - mid[2]) * 0.72];
        const ib: V3 = [mid[0] + (b[0] - mid[0]) * 0.72, mid[1] + (b[1] - mid[1]) * 0.72, mid[2] + (b[2] - mid[2]) * 0.72];
        s.tri(b, a, ib, brown);
        s.tri(ib, a, ia, brown);
        s.tri(mid, ib, ia, paint);
        s.tri(under, a, b, brown);
      }
      s.place({ at: [spot[0], spot[1] + 1, spot[2]], rot: [-Math.PI / 2, 0, 0] }, () => {
        const disc = (k: number) => Array.from({ length: 7 }, (_, i) => [Math.cos((i / 7) * 6.283) * k, Math.sin((i / 7) * 6.283) * k] as const);
        s.plate(disc(r), 0.35, dark, { vary: 0.3 });
        s.place({ at: [0, 0, 0.35] }, () => s.plate(disc(r * 0.5), 0.3, 0xffb347, { mat: MAT.eye }));
      });
    };
    wing('wing', [2.4, 10, 2.8], [[8.6, 11.4, 9], [11, 12, 17], [6.4, 11.6, 21.6], [-0.6, 10.8, 18], [-2.4, 10, 9]], [4.4, 11, 12.6], 2.8);
    wing('tip', [-1, 9.4, 2.8], [[-2.4, 9.6, 9], [-2.6, 10, 15.4], [-8.4, 9.6, 17], [-12.4, 9, 11.6], [-7.6, 8.8, 5]], [-6.2, 9.6, 11], 2);
  });
  s.cracks(['body', 'head'], 3, 5, 0.3);
  menace(s, 'head', [6, 16, 0], 16, 2.3);
  return s.finish();
}
