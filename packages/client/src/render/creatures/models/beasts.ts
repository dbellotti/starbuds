/** Four-legged regulars: fox, skunk, weasel, tusker. */
import { MAT, Sculpt, type Paint, type Rig, type V3 } from '../kit';
import { BRONZE, eye, fringe, INK, LEATHER, LEATHER_DARK, limb, menace, rules, STEEL } from '../parts';

interface LegSpec {
  name: string;
  hip: V3;
  knee: V3;
  foot: V3;
  radii: [number, number, number];
}

/** Mirrored leg pair ending in a blocky paw. */
export function legPair(s: Sculpt, l: LegSpec, paint: Paint, sock: number, paw = 1): void {
  s.sides((x) => {
    s.bone(`${l.name}${x}`, 'root', l.hip);
    limb(s, [l.hip, l.knee], [l.radii[0], l.radii[1]], paint, 6);
    limb(s, [[l.knee[0], l.knee[1] + l.radii[1] * 0.5, l.knee[2]], l.foot], [l.radii[1], l.radii[2]], sock, 5);
    s.loft([
      { p: [l.foot[0] - paw, l.foot[1], l.foot[2]], r: [paw * 0.8, paw] },
      { p: [l.foot[0] + paw * 1.2, l.foot[1] - 0.1, l.foot[2]], r: [paw * 0.75, paw * 1.1] },
      { p: [l.foot[0] + paw * 2.2, l.foot[1] - paw * 0.4, l.foot[2]], r: [paw * 0.3, paw * 0.7] }
    ], sock, { axis: 'x', n: 5, spin: 0.5 });
  });
}

export function buildFox(): Rig {
  const s = new Sculpt(101);
  const coat = 0xc4602a, dark = 0x96441f, white = 0xe9dcc0, sock = 0x35242a;
  const pelt = rules(coat, [(f) => f.ny < -0.55, white], [(f) => f.ny > 0.7, 0xd3743a], [(f) => f.nx < -0.7, dark]);
  s.bone('body', 'root', [0, 10, 0]);
  s.loft([
    { p: [-10.5, 11.4, 0], r: [2.6, 2.6] }, { p: [-7, 11.4, 0], r: [4.2, 4], spin: 0.5 }, { p: [-1, 10.8, 0], r: [4, 3.8] },
    { p: [5, 11.4, 0], r: [5, 4.4], spin: 0.5 }, { p: [9, 13, 0], r: [3.8, 3.4] }
  ], pelt, { axis: 'x', n: 8 });
  s.loft([{ p: [6, 9.4, 0], r: [2.8, 3.4] }, { p: [10, 10.6, 0], r: [2.6, 2.8] }, { p: [11.4, 13, 0], r: [1.4, 1.6] }], white, { axis: 'x', n: 6 });
  legPair(s, { name: 'fore', hip: [6, 10, 2.8], knee: [6, 5.2, 3.2], foot: [6.2, 0.9, 3.2], radii: [2.4, 1.3, 0.95] }, coat, sock);
  legPair(s, { name: 'hind', hip: [-7.6, 11, 2.6], knee: [-7, 5.6, 3.4], foot: [-9, 0.9, 3.4], radii: [3, 1.5, 0.95] }, coat, sock);

  s.bone('tail1', 'body', [-10, 12.4, 0]);
  s.loft([{ p: [-9.4, 12, 0], r: [1.6, 1.6] }, { p: [-13.5, 13.4, 0], r: [3.2, 3.2], spin: 0.5 }, { p: [-18, 15.6, 0], r: [4.1, 4] }], rules(coat, [(f) => f.ny < -0.3, dark]), { n: 7 });
  s.bone('tail2', 'tail1', [-17.6, 15.4, 0]);
  s.loft([{ p: [-16.6, 15, 0], r: [3.8, 3.8] }, { p: [-21, 18, 0], r: [3.8, 3.7], spin: 0.5 }, { p: [-24, 21.6, 0], r: [2.6, 2.5] }, { p: [-25.4, 25.4, 0], r: [0, 0] }],
    rules(coat, [(f) => f.x < -21.6, white], [(f) => f.ny < -0.3, dark]), { n: 7 });

  s.bone('head', 'body', [9, 14.6, 0]);
  s.loft([{ p: [6, 12.6, 0], r: [3.4, 3.2] }, { p: [9.4, 15.6, 0], r: [3.4, 3.4] }], coat, { n: 7 });
  fringe(s, [8.2, 14, 0], [4.2, 4.6], [6.8, 6], 4, 7, 0x5a7050, 0.5);
  s.loft([
    { p: [6.4, 17.4, 0], r: [3, 3.8] }, { p: [9, 17.8, 0], r: [4.4, 5.6], spin: 0.5 }, { p: [12.4, 17.2, 0], r: [3.8, 5] },
    { p: [15.4, 16, 0], r: [2.1, 2.4], spin: 0.5 }, { p: [20.4, 14.9, 0], r: [1.1, 1.1] }
  ], rules(coat, [(f) => f.ny < -0.1 && f.x > 9, white], [(f) => Math.abs(f.nz) > 0.75 && f.y < 17, white], [(f) => f.ny > 0.75, 0xd3743a]), { axis: 'x', n: 8 });
  s.ball([20.6, 15.3, 0], [0.9, 0.8, 0.9], INK, { rows: 3, n: 5, vary: 0 });
  s.sides((x) => {
    eye(s, { at: [12.6, 18.6, 3.2], yaw: 0.62, pitch: 0.6, size: [2.5, 2], white: 0xffd86a, whiteMat: MAT.eye, pupil: INK, scowl: 1, gaze: [0.22, 0.8], brow: dark });
    s.bone(`ear${x}`, 'head', [8.4, 20.6, 3.2]);
    s.place({ at: [8.2, 20.2, 3.4], rot: [0.32, 0.9, 0] }, () => s.leaf([[-2.6, 0], [2.6, 0], [2.3, 3.4], [0.2, 8.4], [-2.4, 3.2]], 1, rules(coat, [(f) => f.y > (s.coarse ? 2.6 : 4.4), INK], [(f) => f.nz > 0.2, white]), { mid: [0, 2.6] }));
  });
  s.cracks(['body'], 5, 6, 0.35);
  menace(s, 'head', [8.8, 25, 0], 17, 2.6);
  return s.finish();
}

export function buildSkunk(): Rig {
  const s = new Sculpt(113);
  const coat = 0x2f2b38, light = 0x423d4c, white = 0xe8e2d4, moss = 0x9aa838;
  const pelt = rules(coat, [(f) => f.ny > 0.62 && Math.abs(f.z) < 2.4, white], [(f) => f.ny > 0.35, light]);
  s.bone('body', 'root', [0, 7, 0]);
  s.loft([
    { p: [-9, 8.6, 0], r: [2.6, 3] }, { p: [-5.5, 8.8, 0], r: [5.4, 5.6], spin: 0.5 }, { p: [0, 8.2, 0], r: [5.2, 5.4] },
    { p: [5, 8, 0], r: [4.2, 4.4], spin: 0.5 }, { p: [8, 9, 0], r: [2.8, 3] }
  ], pelt, { axis: 'x', n: 9, spin: 0.5 });
  legPair(s, { name: 'fore', hip: [5, 6.4, 3], knee: [5, 3.4, 3.4], foot: [5.6, 0.8, 3.5], radii: [2.2, 1.5, 1.1] }, coat, coat);
  legPair(s, { name: 'hind', hip: [-5, 7, 3.6], knee: [-4.6, 3.6, 4.4], foot: [-5, 0.8, 4.4], radii: [2.9, 1.7, 1.1] }, coat, coat);
  // The plume: enormous, striped, arched over the back.
  s.bone('tail1', 'body', [-8, 10, 0]);
  s.loft([{ p: [-7.6, 9.6, 0], r: [2, 2] }, { p: [-11.6, 12.4, 0], r: [3.4, 3.6], spin: 0.5 }, { p: [-13.4, 17.4, 0], r: [4.6, 4.8] }],
    rules(coat, [(f) => Math.abs(f.z) < 1.8, white]), { n: 8 });
  s.bone('tail2', 'tail1', [-13.2, 16.6, 0]);
  s.loft([{ p: [-13, 15.6, 0], r: [4.4, 4.6] }, { p: [-13, 21, 0], r: [5.6, 6.2], spin: 0.5 }, { p: [-10, 26, 0], r: [5, 5.8] }, { p: [-5.6, 28.6, 0], r: [3.2, 4], spin: 0.5 }, { p: [-1.6, 28, 0], r: [0, 0] }],
    rules(coat, [(f) => Math.abs(f.z) < 2.4, white], [(f) => f.nx > 0.4, light]), { n: 8 });
  s.bone('head', 'body', [7, 10.4, 0]);
  fringe(s, [6.8, 9.8, 0], [4, 4.4], [6.4, 6], 3.8, 7, moss, 0.5);
  s.loft([
    { p: [4.8, 11.8, 0], r: [2.8, 3.4] }, { p: [7.6, 12.6, 0], r: [4.4, 5], spin: 0.5 }, { p: [11, 11.8, 0], r: [3.6, 4] },
    { p: [14, 10.6, 0], r: [2, 2.1], spin: 0.5 }, { p: [16.4, 10, 0], r: [1.1, 1.2] }
  ], rules(coat, [(f) => f.ny > 0.3 && Math.abs(f.z) < 1.5, white], [(f) => f.ny > 0.4, light]), { axis: 'x', n: 8, spin: 0.5 });
  s.ball([16.6, 10.4, 0], [0.9, 0.8, 0.9], 0xc97a7a, { rows: 3, n: 5, vary: 0 });
  s.sides((x) => {
    eye(s, { at: [11, 13.7, 2.9], yaw: 0.6, pitch: 0.62, size: [2.3, 1.9], white: 0xd9e05a, whiteMat: MAT.eye, pupil: INK, scowl: 0.8, gaze: [0.35, 0.7], brow: light });
    s.bone(`ear${x}`, 'head', [7, 16, 3]);
    s.ball([7, 16.2, 3.4], [1.2, 1.9, 1.7], light, { rows: 3, n: 6 });
  });
  s.cracks(['body', 'tail2'], 6, 6, 0.35);
  menace(s, 'head', [7.4, 19.4, 0], 16, 2.5);
  return s.finish();
}

export function buildWeasel(): Rig {
  const s = new Sculpt(127);
  const coat = 0xa06a3a, dark = 0x74482a, cream = 0xe6d2a4;
  const pelt = rules(coat, [(f) => f.ny < -0.4, cream], [(f) => f.ny > 0.7, dark]);
  s.bone('body', 'root', [0, 5, 0]);
  s.loft([{ p: [-11, 5.4, 0], r: [2.4, 2.4] }, { p: [-8, 5.8, 0], r: [3.5, 3.4], spin: 0.5 }, { p: [-3, 6.6, 0], r: [3.4, 3.2] }, { p: [1, 6.4, 0], r: [3.2, 3.1] }], pelt, { axis: 'x', n: 7 });
  s.bone('chest', 'body', [0, 6.4, 0]);
  s.loft([{ p: [-1, 6.4, 0], r: [3.1, 3] }, { p: [4, 6.4, 0], r: [3.5, 3.3], spin: 0.5 }, { p: [8, 8, 0], r: [2.9, 2.8] }], pelt, { axis: 'x', n: 7 });
  legPair(s, { name: 'fore', hip: [5, 5, 2.4], knee: [5.4, 2.8, 3], foot: [6, 0.8, 3.2], radii: [1.8, 1.2, 1] }, coat, dark, 1.1);
  legPair(s, { name: 'hind', hip: [-8, 5, 2.4], knee: [-7.6, 2.8, 3.2], foot: [-8, 0.8, 3.3], radii: [2.1, 1.3, 1] }, coat, dark, 1.1);
  s.bone('tail1', 'body', [-10.4, 5.6, 0]);
  s.loft([{ p: [-10, 5.4, 0], r: [1.8, 1.8] }, { p: [-15, 5.4, 0], r: [1.9, 1.9] }, { p: [-19.6, 7, 0], r: [1.7, 1.7] }, { p: [-23, 9.6, 0], r: [0, 0] }], rules(coat, [(f) => f.x < -18, INK]), { n: 6 });
  s.bone('head', 'chest', [7.6, 9, 0]);
  s.loft([{ p: [6, 8, 0], r: [2.8, 2.7] }, { p: [8.6, 11.4, 0], r: [2.8, 2.8] }], pelt, { n: 7 });
  s.loft([
    { p: [6, 12.4, 0], r: [2.6, 3] }, { p: [8.6, 12.8, 0], r: [3.5, 4], spin: 0.5 }, { p: [12, 12, 0], r: [2.9, 3.2] }, { p: [15.6, 11, 0], r: [1.5, 1.6], spin: 0.5 }
  ], rules(coat, [(f) => f.ny < -0.05, cream]), { axis: 'x', n: 8 });
  s.ball([15.8, 11.3, 0], [0.8, 0.7, 0.8], INK, { rows: 3, n: 5, vary: 0 });
  s.sides(() => {
    eye(s, { at: [11.6, 13.3, 2.4], yaw: 0.62, pitch: 0.55, size: [2, 1.7], white: 0xffe08a, whiteMat: MAT.eye, pupil: INK, scowl: 0.9, gaze: [0.4, 0.75] });
    limb(s, [[14.8, 10.2, 0.8], [15.4, 8.4, 0.9]], [0.45, 0.02], 0xf4ead0, 4);
  });
  // Miner's cap with a working lamp.
  s.loft([{ p: [6.8, 14, 0], r: [4.2, 4.4] }, { p: [6.6, 14.8, 0], r: [3.7, 3.9] }, { p: [6, 17, 0], r: [2.8, 2.9], spin: 0.5 }, { p: [5.7, 18, 0], r: [0, 0] }], rules(LEATHER, [(f) => f.y < 14.5, LEATHER_DARK]), { axis: 'y', n: 8 });
  s.place({ at: [8.8, 15.8, 0], rot: [0, Math.PI / 2, 0] }, () => {
    s.plate([[-1.5, -1.5], [1.5, -1.5], [1.9, 0], [1.5, 1.5], [-1.5, 1.5], [-1.9, 0]], 1, BRONZE);
    s.place({ at: [0, 0, 1] }, () => s.plate([[-0.95, -0.95], [0.95, -0.95], [0.95, 0.95], [-0.95, 0.95]], 0.5, 0xffe7a0, { mat: MAT.eye, vary: 0 }));
  });
  s.bone('mound', 'root', [0, 0, 0], { ghost: true });
  const dirt = rules(0x5d4231, [(f) => f.ny > 0.75, 0x74543c]);
  s.loft([{ p: [0, -0.5, 0], r: [13, 11] }, { p: [0, 3.4, 0], r: [9.6, 8.2], spin: 0.5 }, { p: [1, 6.6, 0], r: [5, 4.4] }, { p: [1.4, 8.2, 0], r: [0, 0] }], dirt, { axis: 'y', n: 9, rough: 0.16, vary: 1.6 });
  for (let i = 0; i < (s.coarse ? 4 : 9); i++) {
    const a = i * 2.4;
    const r = 8 + (i % 3) * 2.4;
    s.ball([Math.cos(a) * r - 2, 1.6 + (i % 2) * 2, Math.sin(a) * r * 0.85], [1.7, 1.5, 1.7], dirt, { rows: 2, n: 5, rough: 0.2 });
  }
  s.cracks(['body', 'chest'], 5, 6, 0.32);
  menace(s, 'head', [8, 21.4, 0], 15, 2.3);
  return s.finish();
}

export function buildBoar(): Rig {
  const s = new Sculpt(139);
  const hide = 0x6a4636, dark = 0x452e2c, light = 0x825a44, ivory = 0xe9dfc2;
  const pelt = rules(hide, [(f) => f.ny > 0.6, light], [(f) => f.ny < -0.4 || f.nx < -0.75, dark]);
  s.bone('body', 'root', [0, 14, 0]);
  s.loft([
    { p: [-18, 14, 0], r: [4.4, 4.6] }, { p: [-13, 15, 0], r: [8.4, 8.4], spin: 0.5 }, { p: [-4, 16.4, 0], r: [10, 10.4] },
    { p: [5, 18, 0], r: [11.6, 11.4], spin: 0.5 }, { p: [11, 17, 0], r: [9, 9.4] }
  ], pelt, { axis: 'x', n: 9 });
  legPair(s, { name: 'fore', hip: [7, 12, 7], knee: [7, 6, 7.4], foot: [7.4, 1.5, 7.4], radii: [4.6, 2.9, 2.1] }, hide, dark, 1.8);
  legPair(s, { name: 'hind', hip: [-11, 12, 6], knee: [-10.4, 6, 6.8], foot: [-11.4, 1.5, 6.8], radii: [4.8, 2.7, 2], }, hide, dark, 1.8);
  // Razorback mane.
  s.bone('mane', 'body', [2, 27, 0]);
  for (let i = 0; i < 7; i++) {
    const x = 11 - i * 4.2;
    const y = 29 - Math.abs(i - 1.6) * 1.15;
    s.place({ at: [x, y - 2.6, 0], rot: [0, 0, 0.55] }, () => s.leaf([[-3.2, 0], [3.4, 0], [0.4, 11.5 - i * 0.7]], 1.8, dark));
  }
  s.bone('tail1', 'body', [-18, 16, 0]);
  limb(s, [[-17.6, 16, 0], [-21, 17.4, 0], [-22.6, 14.6, 0], [-23, 11.6, 0]], [1.1, 0.8, 0.7, 1.3], dark, 4);
  // Scrap-iron shoulder yoke.
  s.on('body');
  s.place({ at: [5.6, 18, 0], rot: [0, 0, Math.PI / 2 - 0.1] }, () => s.band([0, 0, 0], [12.6, 12.4], 4, 1.3, rules(LEATHER, [(f) => f.y > 1.2, LEATHER_DARK]), { n: 9 }));
  s.sides(() => s.place({ at: [5, 23, 9.4], rot: [-0.7, 0, 0] }, () => s.plate([[-4.6, -4], [4, -4.6], [5.4, 0], [2.6, 4.6], [-3.4, 4.2], [-5.6, 0.4]], 2, 0x7a6a5c, { bevel: 0.25, face: STEEL })));

  s.bone('head', 'body', [11, 17, 0]);
  s.loft([
    { p: [8, 17, 0], r: [8, 8] }, { p: [14, 16.4, 0], r: [7.8, 7.6], spin: 0.5 }, { p: [19, 14.4, 0], r: [5.4, 5.2] },
    { p: [24, 12.6, 0], r: [3.9, 3.9], spin: 0.5 }, { p: [27, 12, 0], r: [3.6, 3.9] }
  ], pelt, { axis: 'x', n: 8 });
  s.loft([{ p: [26.6, 12, 0], r: [3.7, 4] }, { p: [28.4, 12, 0], r: [3.4, 3.7] }], 0xb57a6a, { axis: 'x', n: 8 });
  s.place({ at: [17.4, 19.8, 0], rot: [0, 0, -0.42] }, () => s.place({ rot: [-Math.PI / 2, 0, 0] }, () => s.plate([[-5, -2.8], [2.4, -2], [4, 0], [2.4, 2], [-5, 2.8]], 1.4, 0x7a6a5c, { bevel: 0.2, face: STEEL })));
  s.sides((x) => {
    if (!s.coarse) s.ball([28.3, 12.4, 1.4], [0.5, 0.9, 0.7], INK, { rows: 2, n: 5, vary: 0 });
    eye(s, { at: [18.2, 18.2, 4.9], yaw: 0.66, pitch: 0.55, size: [2.7, 2.1], white: 0xff8c42, whiteMat: MAT.eye, pupil: INK, scowl: 1, gaze: [0.35, 0.7], brow: dark });
    limb(s, [[22, 10.4, 3.6], [24.6, 9.6, 6.2], [27, 12.6, 7.4], [27.6, 17, 6.8]], [1.6, 1.7, 1.25, 0.05], ivory, 5);
    s.bone(`ear${x}`, 'head', [12, 23, 5.4]);
    s.place({ at: [12, 22.6, 5.6], rot: [0.75, 0.6, 0.3] }, () => s.leaf([[-2.4, 0], [2.4, 0], [2, 3.4], [-0.6, 6.8], [-2.6, 3]], 0.9, rules(hide, [(f) => f.nz > 0, 0x9a6a5c])));
  });
  s.cracks(['body', 'head'], 8, 7, 0.5);
  menace(s, 'head', [14, 29, 0], 26, 3.6);
  return s.finish();
}
