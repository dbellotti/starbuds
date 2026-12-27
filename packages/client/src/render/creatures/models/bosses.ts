import { MAT, Sculpt, type Rig, type V2, type V3 } from '../kit';
import { BRONZE, eye, HOSTILE, INK, limb, rules, STEEL } from '../parts';
import { legPair } from './beasts';

/** Old Howler: a coyote the size of a cart, all jaw and hackles, dragging a broken trap chain. */
export function buildHowler(): Rig {
  const s = new Sculpt(401);
  const coat = 0x857062, dark = 0x4e4148, pale = 0xc9b698, rust = 0xa3663e, grey = 0xd9d2c4;
  const pelt = rules(coat, [(f) => f.ny < -0.45, pale], [(f) => f.ny > 0.65, dark], [(f) => f.nx < -0.7, dark], [(f) => f.x > 6 && f.ny < 0.2, rust]);
  s.bone('body', 'root', [-4, 28, 0]);
  s.loft([
    { p: [-31, 30, 0], r: [5, 5.4] }, { p: [-25, 30, 0], r: [9.6, 9], spin: 0.5 }, { p: [-15, 29, 0], r: [9, 8.4] }, { p: [-6, 28.5, 0], r: [8.6, 8.2], spin: 0.5 }, { p: [2, 29.5, 0], r: [10, 9.4] }
  ], pelt, { axis: 'x', n: 9, rough: 0.05 });
  s.bone('chest', 'body', [0, 30, 0]);
  s.loft([{ p: [-1, 29.6, 0], r: [9.6, 9.2] }, { p: [7, 30.6, 0], r: [13.6, 11.8], spin: 0.5 }, { p: [15, 33, 0], r: [12, 10.4] }, { p: [21, 37, 0], r: [8.4, 8], spin: 0.5 }], pelt, { axis: 'x', n: 9, rough: 0.05 });
  // Hackles.
  for (let i = 0; i < 9; i++) {
    const x = 19 - i * 5.4;
    const y = i < 5 ? 42.5 - i * 0.4 : 40.5 - (i - 4) * 1.1;
    s.on(x > 0 ? 'chest' : 'body');
    s.place({ at: [x, y - 3, (i % 2 ? 1 : -1) * 1.6], rot: [(i % 2 ? 1 : -1) * 0.18, 0, 0.75] }, () => s.leaf([[-4, 0], [4.4, 0], [2.4, 7], [0.4, 19 - i], [-3, 6]], 2.8, rules(dark, [(f) => f.y > 6, 0x6d5a5c])));
  }
  const fore = { name: 'fore', hip: [11, 27, 8] as V3, knee: [10, 14, 9.4] as V3, foot: [12, 2.4, 9.4] as V3, radii: [7, 4, 2.7] as [number, number, number] };
  legPair(s, fore, coat, dark, 3.4);
  legPair(s, { name: 'hind', hip: [-24, 28, 6.4], knee: [-20.4, 15.6, 8.4], foot: [-27, 2.4, 8.4], radii: [8.4, 4.4, 2.6] }, coat, dark, 3.4);
  // Sprung trap still clamped to a foreleg.
  s.on('foreR');
  s.place({ at: [10.8, 7, 9.4] }, () => {
    s.band([0, 0, 0], [4.8, 4.8], 2, 1.2, STEEL, { n: 8 });
    for (let i = 0; i < 6; i++) s.gem([Math.cos(i * 1.047) * 4.8, 1.8, Math.sin(i * 1.047) * 4.8], 0.7, 1.7, 0xb9b4a4, { n: 4 });
  });
  s.bone('tail1', 'body', [-30, 31, 0]);
  s.loft([{ p: [-29, 31, 0], r: [3.6, 3.6] }, { p: [-37, 29, 0], r: [6, 5.8], spin: 0.5 }, { p: [-45, 26, 0], r: [7, 6.6] }], rules(coat, [(f) => f.ny > 0.4, dark]), { n: 7, rough: 0.08 });
  s.bone('tail2', 'tail1', [-44, 26, 0]);
  s.loft([{ p: [-43, 26.6, 0], r: [6.6, 6.2] }, { p: [-52, 25, 0], r: [6, 5.6], spin: 0.5 }, { p: [-59, 27, 0], r: [3.6, 3.4] }, { p: [-64, 31, 0], r: [0, 0] }], rules(coat, [(f) => f.ny > 0.4 || f.x < -56, dark]), { n: 7, rough: 0.08 });

  s.bone('head', 'chest', [19, 40, 0]);
  s.loft([{ p: [13, 36, 0], r: [10, 9] }, { p: [22, 44, 0], r: [9, 8.6] }], rules(coat, [(f) => f.nx > 0.3, pale]), { n: 9 });
  s.place({ at: [20, 46, 0], scale: 1.28 }, () => s.place({ at: [-20, -46, 0] }, () => {
  s.loft([
    { p: [15, 48, 0], r: [6.6, 8] }, { p: [21, 49.4, 0], r: [9.4, 11.4], spin: 0.5 }, { p: [28, 48.6, 0], r: [8, 9.8] },
    { p: [34, 46.4, 0], r: [5, 5.6], spin: 0.5 }, { p: [43, 44.4, 0], r: [3.6, 3.9] }, { p: [48, 43.6, 0], r: [2.4, 2.8], spin: 0.5 }
  ], rules(coat, [(f) => f.x > 36, grey], [(f) => f.ny > 0.7, dark], [(f) => f.ny < -0.2, pale]), { axis: 'x', n: 9 });
  s.ball([48.6, 45, 0], [2, 1.8, 2.3], INK, { rows: 3, n: 6, vary: 0 });
  s.sides((x) => {
    eye(s, { at: [30.6, 50, 7.4], yaw: 0.8, pitch: 0.3, size: [3.8, 3], white: 0xffb52e, whiteMat: MAT.eye, pupil: INK, scowl: 1.05, gaze: [0.2, 0.75], brow: dark });
    for (const [px, l] of [[46, 5], [42.6, 2.8], [39.4, 3.4], [36.4, 2.6]]) limb(s, [[px, 42.6, 2.6], [px + 0.3, 42.4 - l, 2.8]], [1.05, 0.05], 0xf0e6cc, 4);
    // Cheek ruff.
    for (const [ry, l] of [[46, 9], [42.4, 8]]) s.place({ at: [22, ry, 9], rot: [0.2, Math.PI - 0.55, -0.5] }, () => s.leaf([[0, -2.4], [l * 0.6, -2.4], [l, 0], [l * 0.5, 2.4], [0, 2.4]], 1.4, pale));
    s.bone(`ear${x}`, 'head', [19, 56.6, 6]);
    s.place({ at: [19, 55.6, 6.4], rot: [0.32, 0.9, 0.1] }, () => s.leaf(x === 'L'
      ? [[-4.6, 0], [4.8, 0], [4.6, 6], [2.4, 9], [1.4, 7], [-0.4, 11.6], [-4.4, 5.6]]
      : [[-4.6, 0], [4.8, 0], [4.4, 6.4], [0.6, 17], [-4.4, 6]], 1.8, rules(dark, [(f) => f.nz > 0.2, 0xa87f78]), { mid: [0, 4.6] }));
  });
  s.bone('jaw', 'head', [26, 43, 0]);
  s.loft([{ p: [23, 42.4, 0], r: [3, 5.8] }, { p: [34, 40.4, 0], r: [2, 3.6], spin: 0.5 }, { p: [44.6, 40.2, 0], r: [1.3, 2.2] }], rules(grey, [(f) => f.ny > 0.4, 0x8a3f4c]), { axis: 'x', n: 7, spin: 0.5 });
  s.sides(() => {
    for (const [px, l] of [[43.4, 3.6], [39.8, 2.2], [36.4, 2.4]]) limb(s, [[px, 41, 1.9], [px, 41.4 + l, 2.1]], [0.8, 0.05], 0xf0e6cc, 4);
  });
  s.place({ at: [30, 42.4, 0], rot: [0, 0, -0.1] }, () => s.leaf([[-4, -0.6], [11, -0.7], [12, 0.3], [4, 0.9], [-4, 0.8]], 1.9, 0xb5475a));
  }));
  s.cracks(['body', 'chest', 'head'], 12, 8, 0.7);
  s.bone('shards', 'root', [0, 40, 0], { ghost: true });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    s.gem([Math.cos(a) * 40, 34 + (i % 3) * 11, Math.sin(a) * 34], 2, 4 + (i % 3) * 1.4, HOSTILE, { mat: MAT.glow, n: 4 });
  }
  return s.finish({ keepHidden: true });
}

/** The Harvester: a combine that grew a mouth. */
export function buildHarvester(): Rig {
  const s = new Sculpt(419);
  const red = 0x9c3b2c, redDark = 0x6b2a28, cream = 0xd8c79a, iron = 0x5a5560, dark = 0x2e2933, rust = 0x9a5a34;
  s.bone('body', 'root', [0, 26, 0]);
  const hull = rules(red, [(f) => f.ny > 0.6, 0xb04a35], [(f) => f.ny < -0.3 || f.nx < -0.7, redDark]);
  s.loft([
    { p: [-46, 34, 0], r: [12, 21] }, { p: [-40, 35, 0], r: [17, 25] }, { p: [-8, 36, 0], r: [18.4, 26] }, { p: [12, 34, 0], r: [16, 25] }, { p: [20, 28, 0], r: [11, 22] }
  ], hull, { axis: 'x', n: 8, spin: 0.5, square: 0.55, rough: 0.02 });
  s.sides(() => {
    s.place({ at: [-14, 34, 25.4] }, () => s.plate([[-24, -9], [20, -9], [23, 0], [20, 6], [-24, 8]], 1.6, cream, { bevel: 0.06 }));
    for (let i = 0; i < 4; i++) s.place({ at: [-32 + i * 6.4, 33, 27] }, () => s.plate([[-2, -5.4], [1.6, -5.4], [2, 5], [-1.6, 5]], 0.8, dark));
    s.place({ at: [-6, 41, 26.6], rot: [0, 0, 0.2] }, () => s.plate([[-5, -2], [6, -3], [4, 2.4], [-4, 3]], 0.7, rust));
  });
  // Grain hopper and spiked stack.
  s.loft([{ p: [-24, 50, 0], r: [16, 17] }, { p: [-24, 62, 0], r: [20, 21] }, { p: [-24, 62, 0], r: [17, 18] }, { p: [-24, 57, 0], r: [14, 15] }], rules(redDark, [(f) => f.ny > 0.5 && f.y < 61, 0xc79a4b], [(f) => f.y > 60, red]), { axis: 'y', n: 8, spin: 0.5, square: 0.5, capStart: false });
  s.loft([{ p: [-2, 50, -18], r: [2.4, 2.4] }, { p: [-2, 70, -18], r: [2.4, 2.4] }, { p: [-3, 76, -18], r: [4, 4] }, { p: [-3, 76, -18], r: [2, 2] }], rules(iron, [(f) => f.y > 72, HOSTILE]), { axis: 'y', n: 6 });
  // Cab: the skull. Glass is dark, the eyes are headlights.
  s.loft([{ p: [6, 48, 0], r: [12.4, 15] }, { p: [7, 60, 0], r: [11.6, 14.4] }, { p: [5, 66, 0], r: [9.4, 12] }], rules(red, [(f) => f.ny > 0.7, redDark]), { axis: 'y', n: 8, spin: 0.5, square: 0.55, rough: 0.02 });
  s.place({ at: [17.4, 56.4, 0], rot: [0, Math.PI / 2, 0] }, () => s.plate([[-10.6, -5.4], [10.6, -5.4], [9.8, 5.6], [-9.8, 5.6]], 1.4, dark, { bevel: 0.06, face: 0x39324a }));
  s.sides(() => {
    s.place({ at: [18.4, 57, 5.4], rot: [0, Math.PI / 2 - 0.12, 0] }, () => {
      const lamp = (r: number): V2[] => Array.from({ length: 8 }, (_, i) => [Math.cos(((i + 0.5) / 8) * 6.283) * r, Math.sin(((i + 0.5) / 8) * 6.283) * r]);
      s.plate(lamp(4.9), 2.4, iron, { bevel: 0.12 });
      s.place({ at: [0, 0, 2.2] }, () => s.plate(lamp(3.7), 0.9, 0xffe08a, { mat: MAT.eye, bevel: 0.3, vary: 0.3 }));
      s.plate([[5.8, 0.8], [5.6, 3.6], [-6, 8], [-6.4, 4.8]], 2.6, redDark, { bevel: 0.08 });
    });
    // Broken horns made of the auger frame.
    limb(s, [[3, 65, 9], [2, 73, 15], [7, 80, 18], [13, 83, 17]], [3, 2.6, 1.9, 0.1], rust, 5);
  });
  for (const [name, x, y, z, r, w] of [['wheelR', 8, 17, 25, 17, 10], ['wheelL', 8, 17, -35, 17, 10], ['rearR', -36, 11, 24, 11, 7], ['rearL', -36, 11, -31, 11, 7]] as const) {
    s.bone(name, 'root', [x, y, z + w / 2]);
    s.place({ at: [x, y, z] }, () => {
      const rim = (n: number, k: number, spin = 0): V2[] => Array.from({ length: n }, (_, i) => [Math.cos(((i + spin) / n) * 6.283) * k, Math.sin(((i + spin) / n) * 6.283) * k]);
      s.plate(rim(12, r), w, rules(dark, [(f) => Math.abs(f.nz) < 0.4, 0x3b3440]));
      for (let i = 0; i < 8; i++) s.place({ rot: [0, 0, (i / 8) * 6.283] }, () => s.place({ at: [r - 0.6, 0, 0] }, () => s.plate([[0, -2], [2, -1.4], [2, 1.4], [0, 2]], w, 0x3b3440)));
      const outer = z > 0 ? w : -1.2;
      s.place({ at: [0, 0, outer] }, () => s.plate(rim(6, r * 0.52), 1.2, cream, { bevel: 0.3, face: rust }));
    });
  }
  // Header: a wide jaw of knives with the reel above it.
  s.bone('header', 'body', [18, 16, 0]);
  s.loft([{ p: [16, 16, 0], r: [9, 34] }, { p: [27, 13, 0], r: [9, 38] }, { p: [31, 8, 0], r: [4, 38] }], rules(redDark, [(f) => f.ny > 0.4, red]), { axis: 'x', n: 6, square: 0.75, spin: 0.5, rough: 0.01 });
  s.sides(() => {
    s.place({ at: [0, 0, 36] }, () => s.plate([[14, 4], [44, 2], [58, 5], [50, 13], [42, 28], [22, 28]], 4, rules(red), { bevel: 0.08, face: 0xb04a35 }));
  });
  for (let i = 0; i < 11; i++) {
    const z = (i - 5) * 6.6;
    s.loft([{ p: [30, 6, z], r: [2.6, 2.8] }, { p: [40, 4.4, z], r: [1.6, 2] }, { p: [50, 3.4, z], r: [0, 0] }], rules(STEEL, [(f) => f.ny > 0.4, 0xc4bfae]), { axis: 'x', n: 4 });
  }
  s.bone('reel', 'header', [38, 22, 0]);
  s.place({ at: [38, 22, 0], rot: [Math.PI / 2, 0, 0] }, () => s.loft([{ p: [0, -36, 0], r: [2, 2] }, { p: [0, 36, 0], r: [2, 2] }], iron, { axis: 'y', n: 6 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    s.place({ at: [38, 22, 0], rot: [0, 0, a] }, () => {
      for (const z of [-34, 0, 34]) s.place({ at: [0, 0, z - 0.8] }, () => s.plate([[0, -1], [13, -1.2], [13, 1.2], [0, 1]], 1.6, rust));
      s.loft([{ p: [13, 0, -36], r: [0.8, 1.2] }, { p: [13, 0, 36], r: [0.8, 1.2] }], BRONZE, { n: 4 });
      for (let k = 0; k < 6; k++) s.place({ at: [12.6, 0, (k - 2.5) * 12 - 2.6 + (i % 2) * 3] }, () => s.plate([[0, -1.6], [2, -1.8], [9, 2.4], [0, 1.6]], 1.4, 0xb9b4a4, { bevel: 0.1 }));
    });
  }
  s.cracks(['body'], 12, 7, 0.9);
  s.bone('shards', 'root', [0, 60, 0], { ghost: true });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    s.gem([Math.cos(a) * 46 - 8, 70 + (i % 3) * 8, Math.sin(a) * 38], 2.4, 5 + (i % 2) * 2, HOSTILE, { mat: MAT.glow, n: 4 });
  }
  return s.finish({ keepHidden: true });
}

/** Plates per shell layer. Layer k is shed when the boss enters phase k + 1. */
export const HEART_PLATES = 12;

/** The Heart: a meteor core with an eye in it, wrapped in slabs that come loose phase by phase. */
export function buildHeart(): Rig {
  const s = new Sculpt(433);
  const rock = 0x4a3f55, rockLight = 0x65566c, rockDark = 0x2f2839;
  const stone = rules(rock, [(f) => f.ny > 0.5, rockLight], [(f) => f.ny < -0.4, rockDark]);
  // Crater lip the core hovers over.
  s.bone('nest', 'root', [0, 0, 0]);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    s.place({ at: [Math.cos(a) * 41, 0, Math.sin(a) * 41], rot: [0, -a, -0.45 - (i % 2) * 0.25] }, () => {
      s.loft([{ p: [0, -3, 0], r: [6, 7] }, { p: [0, 7, 0], r: [4.6, 5.4], spin: 0.5 }, { p: [1, 16 + (i % 3) * 6, 0], r: [0, 0] }], stone, { axis: 'y', n: 5, rough: 0.14, capStart: false });
    });
  }
  s.bone('core', 'root', [0, 46, 0]);
  s.ball([0, 46, 0], [31, 33, 31], stone, { rows: 6, n: 10, rough: 0.06, vary: 1.4 });
  // Molten seam: glowing inner facets showing through slits.
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const y = -0.75 + (i / 8) * 1.5;
    const r = Math.sqrt(1 - y * y * 0.8);
    s.place({ at: [Math.cos(a) * 29.4 * r, 46 + y * 30, Math.sin(a) * 29.4 * r], rot: [0, -a, y] }, () =>
      s.place({ rot: [0, Math.PI / 2, 0] }, () => s.plate([[-2.4, -6], [1.6, -3.4], [3, 2], [0.8, 7], [-2.6, 3]], 2.6, HOSTILE, { mat: MAT.glow, bevel: 0.35, vary: 2 })));
  }
  s.bone('eye', 'core', [26, 48, 0]);
  s.place({ at: [27, 49, 0], rot: [0, Math.PI / 2, 0] }, () => s.place({ rot: [-0.28, 0, 0] }, () => {
    s.plate([[-17, 1], [-10, -8.6], [0, -11.4], [10, -8.6], [17, 1], [9, 8], [0, 9.6], [-9, 8]], 5, rockDark, { bevel: 0.1 });
    s.place({ at: [0, 0, 4.4] }, () => s.plate([[-13.6, 0.6], [-8, -6.6], [0, -8.8], [8, -6.6], [13.6, 0.6], [7, 5.6], [0, 6.8], [-7, 5.6]], 1.2, 0xffd9e8, { mat: MAT.glow, vary: 0.4 }));
    s.bone('iris', 'eye', [33, 49, 0]);
    s.place({ at: [0, -0.8, 5.4] }, () => {
      const ring = (r: number, k = 1): V2[] => Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * 6.283) * r * k, Math.sin((i / 8) * 6.283) * r]);
      s.plate(ring(6.6), 0.9, HOSTILE, { mat: MAT.glow, vary: 1.4 });
      s.place({ at: [0, 0, 0.9] }, () => s.plate(ring(5, 0.32), 0.5, INK, { vary: 0 }));
    });
    s.on('eye');
    for (const k of [-1, 1]) s.plate([[k * 1, 3.4], [k * 1.6, 9.6], [k * 19, 15.4], [k * 19.6, 8.6]], 10, rock, { bevel: 0.14, face: rockLight });
  }));
  for (let i = 0; i < HEART_PLATES; i++) {
    // Leave a gap at the front for the eye.
    const row = i % 3;
    const a = 0.95 + ((Math.floor(i / 3) + row * 0.33) / 4) * (Math.PI * 2 - 1.5);
    const lat = [0.05, 0.72, -0.62][row];
    const c = Math.cos(lat);
    const at: V3 = [Math.cos(a) * 41 * c, 46 + Math.sin(lat) * 42, Math.sin(a) * 41 * c];
    s.bone(`plate${i}`, 'core', at);
    s.place({ at, rot: [0, -a, lat] }, () => s.place({ rot: [0, Math.PI / 2, 0] }, () => {
      const w = 13 + s.rng() * 3;
      const h = 12 + s.rng() * 3;
      s.plate([[-w * 0.9, -h * 0.5], [-w * 0.2, -h], [w * 0.7, -h * 0.8], [w, h * 0.1], [w * 0.45, h * 0.95], [-w * 0.6, h * 0.8]], 6, stone, { bevel: 0.24, face: rockLight, vary: 1.4 });
      s.place({ at: [0, 0, -1] }, () => s.plate([[-w * 0.6, -h * 0.4], [w * 0.5, -h * 0.5], [w * 0.6, h * 0.3], [-w * 0.3, h * 0.6]], 0.9, HOSTILE, { mat: MAT.glow, vary: 1.5 }));
    }));
  }
  s.cracks(['core'], 14, 9, 0.9, MAT.glow, HOSTILE);
  s.cracks(Array.from({ length: HEART_PLATES }, (_, i) => `plate${i}`), 14, 5, 0.7, MAT.glow, HOSTILE);
  return s.finish({ keepHidden: true });
}
