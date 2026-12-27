import type { BiomeId } from '@starbuds/shared';

import type { Facets, Paint, V3 } from './facets';
import type { Palette } from './palette';

/** Draws a prop around its own base centre, in world units. `v` is the prop's 0..1 variant. */
export type PropArt = (f: Facets, v: number, p: Palette) => void;

const RED = [0x8c3b33, 0x823630, 0x964238, 0x7a332e];
const TRIM = [0xc9b692, 0xbba884];
const ROOF = [0x4b3f49, 0x433843, 0x544650];
const PLANK = [0x7a5a41, 0x6e503a, 0x866449];
const DARK_WOOD = [0x4f3a30, 0x46332b, 0x59423a];
const STRAW = [0xc79a4b, 0xbb8f43, 0xd3a857, 0xb0853d];
const METAL = [0x8a8d96, 0x7d808b, 0x979aa1];
const RUST = [0x8a5138, 0x7a4633, 0x99603f];
const STONE = [0x7d7a7b, 0x6f6d71, 0x8a8682];
const GLASS = 0xffc66b;
const PSI = [0x8fd3ff, 0xb7a4ff, 0xe9f2ff, 0x9db4ff, 0xc9b6ff];
const TREE_GREENS: Paint = [0x5b6b3c, 0x64743f, 0x52633a, 0x6c7a44];

function lit(f: Facets, amount: number, draw: () => void): void {
  const cast = f.cast;
  f.glow = amount;
  f.cast = false;
  draw();
  f.glow = 0;
  f.cast = cast;
}

/** X-braced plank door on the face at z. */
function door(f: Facets, x: number, z: number, w: number, h: number): void {
  f.box(x, 0, z, w, h, 2, PLANK);
  for (const s of [-1, 1]) f.bar([x - (w / 2) * s, 2, z + 2], [x + (w / 2) * s, h - 2, z + 2], 3, TRIM);
  f.bar([x - w / 2, h, z + 2], [x + w / 2, h, z + 2], 4, TRIM);
  f.bar([x - w / 2, 0, z + 2], [x - w / 2, h, z + 2], 3.5, TRIM);
  f.bar([x + w / 2, 0, z + 2], [x + w / 2, h, z + 2], 3.5, TRIM);
}

function window(f: Facets, x: number, y: number, z: number, s: number): void {
  lit(f, 1, () => f.box(x, y, z, s, s, 1.5, GLASS));
  f.bar([x - s / 2 - 1, y + s, z + 1], [x + s / 2 + 1, y + s, z + 1], 3, TRIM);
  f.bar([x - s / 2 - 1, y, z + 1], [x + s / 2 + 1, y, z + 1], 3, TRIM);
  f.bar([x, y, z + 1.4], [x, y + s, z + 1.4], 1.5, TRIM);
}

const barn: PropArt = (f) => {
  const [w, d, h] = [210, 134, 58];
  f.box(0, 0, -6, w, h, d - 14, RED);
  // Gambrel roof: a steep skirt, then a shallow cap.
  const eave = d / 2 + 2;
  const z0 = -6;
  const lower: V3[] = [[-w / 2 - 7, h - 6, z0 + eave], [w / 2 + 7, h - 6, z0 + eave]];
  const knee = 34;
  const [ky, top] = [h + 32, h + 50];
  const inside: V3 = [0, h - 20, z0];
  for (const s of [1, -1]) {
    const flip = (p: V3): V3 => [p[0], p[1], z0 + (p[2] - z0) * s];
    const steps = 5;
    for (let i = 0; i < steps; i += 1) {
      const x0 = -w / 2 - 7 + ((w + 14) * i) / steps;
      const x1 = x0 + (w + 14) / steps;
      f.quad(flip([x0, h - 6, lower[0][2]]), flip([x1, h - 6, lower[0][2]]), flip([x1, ky, z0 + knee]), flip([x0, ky, z0 + knee]), ROOF, inside);
      f.quad(flip([x0, ky, z0 + knee]), flip([x1, ky, z0 + knee]), flip([x1, top, z0]), flip([x0, top, z0]), ROOF, inside);
    }
    f.bar(flip([-w / 2 - 7, h - 6, lower[0][2]]), flip([w / 2 + 7, h - 6, lower[0][2]]), 4, TRIM);
  }
  for (const s of [-1, 1]) {
    const x = (w / 2) * s;
    f.quad([x, h, z0 - eave + 8], [x, h, z0 + eave - 8], [x, ky, z0 + knee - 2], [x, ky, z0 - knee + 2], RED, inside);
    f.tri([x, ky, z0 - knee + 2], [x, ky, z0 + knee - 2], [x, top - 2, z0], RED, inside);
  }
  // Front dormer gives the long roof a face.
  f.box(0, h - 8, 44, 62, 34, 34, RED);
  f.gable(0, h + 26, 42, 72, 22, 48, ROOF, RED);
  for (const s of [-1, 1]) f.bar([31 * s, 0, z0 + d / 2 - 7], [31 * s, h + 20, 61], 5, TRIM);
  door(f, 0, 55, 54, 46);
  window(f, 0, h + 1, 61, 18);
  for (const x of [-72, 72]) {
    window(f, x, 20, 54, 16);
    f.bar([x * 1.42, 0, 54], [x * 1.42, h - 6, 54], 4, TRIM);
  }
  f.box(-86, 0, 62, 18, 13, 13, STRAW);
  f.box(-70, 0, 60, 13, 10, 11, PLANK);
};

const silo: PropArt = (f, v) => {
  const metal = v < 0.5 ? METAL : [0x8b8478, 0x7e776d, 0x99917f];
  f.lathe(0, 0, 9, [[0, 27], [38, 26], [40, 27.5], [44, 26], [84, 25.5]], metal, 0.01);
  f.lathe(0, 0, 9, [[84, 28], [104, 15], [113, 0]], ROOF, 0.02);
  for (let y = 8; y < 80; y += 12) f.bar([-6, y, 27.5], [6, y, 27.5], 2, DARK_WOOD);
  for (const s of [-1, 1]) f.bar([6 * s, 0, 28.5], [6 * s, 88, 27.5], 2, DARK_WOOD);
};

const coop: PropArt = (f) => {
  for (const [x, z] of [[-38, -20], [38, -20], [-38, 20], [38, 20]]) f.box(x, 0, z, 6, 12, 6, DARK_WOOD);
  f.box(0, 11, 0, 84, 30, 48, [0xa4603f, 0x98583b, 0xb06a46]);
  f.gable(0, 40, 0, 98, 24, 64, ROOF, [0xa4603f, 0x98583b]);
  f.box(-20, 12, 24, 18, 20, 2, 0x2a2028);
  f.bar([-20, 13, 26], [-34, 0, 46], 9, PLANK);
  window(f, 18, 19, 24, 13);
};

const windmill: PropArt = (f) => {
  for (const [x, z] of [[-22, -22], [22, -22], [22, 22], [-22, 22]]) f.bar([x, 0, z], [x * 0.25, 104, z * 0.25], 5, DARK_WOOD, 3.5);
  for (const [y, r] of [[30, 17.3], [62, 12.2]]) {
    const c: V3[] = [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]];
    for (let i = 0; i < 4; i += 1) {
      f.bar(c[i], c[(i + 1) % 4], 3, PLANK);
      const next = c[(i + 1) % 4];
      f.bar(c[i], [next[0] * 0.72, y + 30, next[2] * 0.72], 2, PLANK);
    }
  }
  f.box(0, 102, 0, 14, 12, 22, RED);
  f.box(0, 0, 0, 30, 14, 30, STONE, 0.9);
};

/** The sails, drawn separately because they turn. Hub at the origin, facing +z. */
export function windmillSails(f: Facets): void {
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [px, py] = [-s, c];
    f.tri([c * 8, s * 8, 0], [c * 36 + px * 9, s * 36 + py * 9, 3], [c * 36 - px * 5, s * 36 - py * 5, -1], i % 2 ? TRIM : METAL, [0, 0, -100]);
  }
  f.box(0, -4, 0, 8, 8, 6, RUST);
}

const tractor: PropArt = (f, v) => tractorBody(f, v < 0.5 ? RED : [0x5e7a4a, 0x557043, 0x688551]);

function wheel(f: Facets, x: number, y: number, z: number, r: number, w: number): void {
  f.at(x, y, z, 0, 1, () => f.tilt(0, Math.PI / 2, () => {
    f.at(0, -w / 2, 0, 0, 1, () => f.lathe(0, 0, 9, [[0, 0], [0.1, r * 0.8], [w * 0.2, r], [w * 0.8, r], [w, r * 0.8]], [0x2f2a33, 0x37313a]));
    f.at(0, w / 2, 0, 0, 1, () => f.lathe(0, 0, 6, [[0, r * 0.45], [1.5, r * 0.35]], STRAW));
  }));
}

function tractorBody(f: Facets, body: Paint): void {
  f.box(12, 13, 0, 34, 16, 16, body, 0.94);
  f.box(-12, 12, 0, 22, 12, 22, body);
  f.box(-15, 24, 0, 12, 4, 14, DARK_WOOD);
  f.bar([-22, 24, 0], [-26, 40, 0], 10, DARK_WOOD, 8);
  f.bar([20, 28, -3], [20, 46, -3], 3, METAL);
  f.bar([2, 27, 0], [-5, 36, 0], 2, DARK_WOOD);
  lit(f, 0.9, () => {
    f.box(30, 20, 5, 2, 4, 4, GLASS);
    f.box(30, 20, -5, 2, 4, 4, GLASS);
  });
  for (const s of [-1, 1]) {
    wheel(f, -14, 16, 17 * s, 16, 9);
    wheel(f, 20, 9, 12 * s, 9, 6);
  }
}

const COIL = [0x8f672e, 0x855f2a];

/** Rolled bale lying along z, net wrap round the barrel and the coil showing at the near end. */
export function roundBale(f: Facets, r: number, long: number): void {
  const n = 12;
  const at = (a: number, z: number, k = r): V3 => [Math.cos(a) * k, r + Math.sin(a) * k, z];
  for (let i = 0; i < n; i += 1) {
    const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const strip = (z0: number, z1: number, k: number, paint: Paint): void =>
      f.quad(at(a, z0 * long, k), at(b, z0 * long, k), at(b, z1 * long, k), at(a, z1 * long, k), paint, [0, r, 0]);
    strip(-0.5, 0.5, r, STRAW);
    f.cast = false;
    for (const z of [-0.25, 0.25]) strip(z - 0.05, z + 0.05, r * 1.03, COIL);
    f.cast = true;
    for (const s of [-0.5, 0.5]) f.tri(at(a, s * long), at(b, s * long), [0, r, s * long], [0xd9b264, 0xcfa656], [0, r, 0]);
  }
  const turns = 2.6;
  const steps = Math.round(turns * 9);
  const width = r * 0.13;
  f.cast = false;
  for (let i = 0; i < steps; i += 1) {
    const p = (j: number, w: number): V3 => at((j / 9) * Math.PI * 2, long / 2 + 0.5, r * (0.1 + (0.78 * j) / steps) + w);
    f.quad(p(i, 0), p(i + 1, 0), p(i + 1, width), p(i, width), COIL, [0, r, 0]);
  }
  f.cast = true;
}

const hay: PropArt = (f, v) => {
  if (v < 0.55) {
    // Never end-on away from the camera: the coil is what says "hay" and not "boulder".
    f.at(0, 0, 0, (v / 0.55 - 0.5) * 1.5 + (v < 0.275 ? -0.25 : 0.25), 1, () => roundBale(f, 14, 25));
  } else {
    f.box(0, 0, 0, 29, 15, 22, STRAW, 0.97);
    f.at(0, 15, 0, 0.5, 1, () => f.box(0, 0, 0, 22, 12, 18, STRAW, 0.95));
  }
};

const haystack: PropArt = (f) => {
  // Three rolled bales, stacked the way every farm stacks them.
  for (const [x, y, z] of [[-15.5, 0, 0], [15.5, 0, 2], [0, 26, -1]]) f.at(x, y, z, x * 0.004, 1, () => roundBale(f, 15.5, 46));
};

const trough: PropArt = (f) => {
  f.box(0, 0, 0, 56, 14, 22, PLANK, 1.05);
  f.glow = 0.2;
  f.box(0, 13, 0, 50, 2, 16, [0x3f7184, 0x38687c]);
  f.glow = 0;
};

const crate: PropArt = (f, v) => {
  f.at(0, 0, 0, v * 0.8 - 0.4, 1, () => {
    f.box(0, 0, 0, 24, 22, 24, PLANK);
    for (const s of [-1, 1]) {
      f.bar([-12, 11 + 10 * s, 12.4], [12, 11 + 10 * s, 12.4], 3.5, DARK_WOOD);
      f.bar([12 * s, 0, 12.4], [12 * s, 22, 12.4], 3.5, DARK_WOOD);
    }
    if (v > 0.6) f.at(1, 22, -1, 0.5, 0.72, () => f.box(0, 0, 0, 24, 22, 24, PLANK));
  });
};

const barrel: PropArt = (f) => {
  f.lathe(0, 0, 8, [[0, 9.5], [8, 12], [18, 12], [27, 9.5]], [PLANK, RUST, PLANK, DARK_WOOD]);
};

const well: PropArt = (f) => {
  f.lathe(0, 0, 8, [[0, 15.5], [14, 15], [14.5, 11], [8, 10]], STONE, 0.04, false);
  f.lathe(0, 0, 8, [[7, 0], [8, 11]], 0x22303c);
  for (const s of [-1, 1]) f.bar([13 * s, 8, 0], [13 * s, 38, 0], 3.5, DARK_WOOD);
  f.gable(0, 36, 0, 36, 13, 30, ROOF, PLANK);
};

const cart: PropArt = (f) => {
  f.box(0, 11, 0, 44, 11, 22, PLANK, 1.08);
  f.box(0, 21, 0, 38, 4, 16, STRAW, 0.7);
  wheel(f, -8, 10, 14, 10, 4);
  wheel(f, -8, 10, -14, 10, 4);
  f.bar([20, 14, 7], [40, 3, 7], 3, DARK_WOOD);
  f.bar([20, 14, -7], [40, 3, -7], 3, DARK_WOOD);
};

const scarecrow: PropArt = (f, v) => {
  f.at(0, 0, 0, v - 0.5, 1, () => {
    f.bar([0, 0, 0], [0, 40, 0], 3.5, DARK_WOOD);
    f.bar([-20, 30, 0], [20, 31, 0], 3, DARK_WOOD);
    f.box(0, 18, 0, 13, 16, 8, RED, 1.25);
    for (const s of [-1, 1]) f.box(14 * s, 27, 0, 13, 7, 6, RED, 0.9);
    f.blob(0, 42, 0, 7, 8, 7, STRAW, 0.1);
    f.lathe(0, 0, 7, [[46, 13], [47.5, 7], [57, 4]], DARK_WOOD, 0.05);
  });
};

function broadleaf(f: Facets, v: number, leaf: Paint, bark: Paint, scale = 1): void {
  f.at(0, 0, 0, v * 6.28, scale * (0.9 + v * 0.35), () => {
    f.lathe(0, 0, 5, [[0, 7], [6, 4.4], [30, 3.6]], bark, 0.08);
    f.sway = 0.16;
    f.blob(0, 41, 0, 21, 16, 20, leaf, 0.16);
    f.blob(11, 53, 3, 14, 12, 13, leaf, 0.16);
    f.blob(-9, 51, -6, 13, 11, 12, leaf, 0.16);
    f.sway = 0;
  });
}

const farmTree: PropArt = (f, v, p) => broadleaf(f, v, v < 0.72 ? TREE_GREENS : p.leaf2, p.bark);

/** Every orchard tree has been combed the same way, towards the crater. */
export const LEAN: readonly [number, number] = [0.5, -0.34];

const leaningTree: PropArt = (f, v, p) => {
  f.at(0, 0, 0, 0, 0.95 + v * 0.35, () => {
    const spin = v * 6.28;
    f.lathe(0, 0, 5, [[0, 8], [7, 4.8], [34, 3.4]], p.bark, 0.08);
    f.bar([0, 22, 0], [-12, 38, 4], 3, p.bark, 2);
    f.sway = 0.18;
    const leaf = v < 0.75 ? p.leaf : p.leaf2;
    f.at(0, 44, 0, 0, 1, () => {
      f.blob(0, 0, 0, 24, 13, 18, leaf, 0.18);
      f.blob(13, 9, -4, 17, 10, 14, leaf, 0.18);
      f.blob(Math.cos(spin) * 10, -5, 9, 12, 8, 11, leaf, 0.18);
    });
    f.sway = 0;
    if (v > 0.35) for (let i = 0; i < 4; i += 1) f.blob(Math.cos(spin + i * 1.7) * 17, 33, 9 + Math.sin(i * 2) * 7, 2.6, 2.6, 2.6, [0xc4503a, 0xd4743c], 0);
  }, LEAN[0], LEAN[1]);
};

const bigTree: PropArt = (f, v, p) => {
  f.at(0, 0, 0, 0, 1, () => {
    f.lathe(0, 0, 7, [[0, 25], [10, 15], [40, 11], [62, 9]], p.bark, 0.1);
    for (let i = 0; i < 5; i += 1) f.bar([Math.cos(i * 1.26) * 12, 8, Math.sin(i * 1.26) * 12], [Math.cos(i * 1.26) * 29, 0, Math.sin(i * 1.26) * 29], 8, p.bark, 3);
    f.box(3, 20, 11, 8, 12, 3, 0x1e1820);
    f.sway = 0.12;
    const leaf = v < 0.5 ? p.leaf : p.leaf2;
    f.blob(0, 72, 0, 44, 20, 34, leaf, 0.17);
    f.blob(24, 88, -8, 30, 16, 24, leaf, 0.17);
    f.blob(-20, 84, 6, 26, 14, 22, leaf, 0.17);
    f.sway = 0;
  }, LEAN[0] * 0.8, LEAN[1] * 0.8);
};

const rock: PropArt = (f, v, p) => {
  f.blob(0, 5, 0, 14, 11 + v * 7, 12, p.rock, 0.2);
  f.blob(9, 2, 8, 6, 5, 6, p.rock, 0.2);
};

const boulder: PropArt = (f, v, p) => {
  f.blob(-3, 12, -3, 28, 24 + v * 14, 25, p.rock, 0.2);
  f.blob(17, 6, 15, 12, 11, 11, p.rock, 0.2);
  f.blob(-20, 4, 16, 9, 7, 8, p.rock, 0.2);
};

const mill: PropArt = (f) => {
  const h = 62;
  // Three walls and a half: the roof went when the sky did.
  f.box(0, 0, -50, 140, h, 12, STONE);
  f.box(-64, 0, -4, 12, h - 8, 90, STONE);
  f.box(64, 0, -22, 12, h - 22, 54, STONE);
  f.box(-38, 0, 46, 58, 34, 12, STONE);
  f.box(-54, 34, 46, 26, 14, 12, STONE, 0.7);
  f.box(46, 0, 46, 26, 18, 12, STONE, 0.8);
  f.box(0, 0, 0, 130, 3, 90, DARK_WOOD);
  f.quad([-72, h + 26, -4], [6, h + 26, -4], [12, h, -58], [-72, h, -58], ROOF, [0, -100, 0]);
  f.quad([-72, h + 26, -4], [-20, h + 26, -4], [-40, h - 4, 40], [-72, h - 4, 40], ROOF, [0, -100, 0]);
  for (const x of [-60, -30, 4]) f.bar([x, h + 24, -4], [x + 3, h - 6, 42], 4, DARK_WOOD);
  f.bar([-72, h + 25, -4], [56, h + 16, -6], 5, DARK_WOOD);
  window(f, -8, 22, -43.5, 16);
  // Water wheel, long since stopped.
  f.at(34, 26, 60, 0, 1, () => {
    for (let i = 0; i < 10; i += 1) {
      const [a, b] = [(i / 10) * 6.283, ((i + 1) / 10) * 6.283];
      for (const z of [-7, 7]) f.bar([Math.cos(a) * 29, Math.sin(a) * 29, z], [Math.cos(b) * 29, Math.sin(b) * 29, z], 4, PLANK);
      f.bar([Math.cos(a) * 29, Math.sin(a) * 29, -9], [Math.cos(a) * 29, Math.sin(a) * 29, 9], 4.5, DARK_WOOD);
      if (i % 2 === 0) f.bar([0, 0, 7], [Math.cos(a) * 28, Math.sin(a) * 28, 7], 3, DARK_WOOD);
    }
  });
};

const press: PropArt = (f) => {
  f.lathe(0, 0, 8, [[0, 40], [9, 38], [10, 30]], STONE, 0.03);
  f.lathe(0, 0, 8, [[10, 20], [34, 21], [35, 17], [30, 16]], [PLANK, DARK_WOOD, PLANK], 0.02, false);
  f.lathe(0, 0, 8, [[28, 0], [29, 16]], [0x9a4a34, 0xb05a38]);
  for (const s of [-1, 1]) f.bar([30 * s, 0, 0], [30 * s, 66, 0], 7, DARK_WOOD);
  f.bar([-36, 64, 0], [36, 64, 0], 8, DARK_WOOD);
  f.bar([0, 30, 0], [0, 78, 0], 5, METAL);
  f.bar([-26, 76, 8], [26, 76, -8], 4, PLANK);
  f.lathe(-26, 30, 7, [[0, 8], [7, 10], [15, 10], [22, 8]], [PLANK, RUST, PLANK]);
  for (let i = 0; i < 6; i += 1) f.blob(20 + (i % 3) * 7, 3, 28 + Math.floor(i / 3) * 7, 3.6, 3.6, 3.6, [0xc4503a, 0xd4743c, 0xb34033], 0);
};

const mushroom: PropArt = (f, v) => {
  const cap = v < 0.5 ? [0x9b4a5c, 0x8a4256, 0xab5564] : [0x4f7f86, 0x477379, 0x5a8d92];
  const one = (x: number, z: number, s: number): void => f.at(x, 0, z, 0, s, () => {
    f.lathe(0, 0, 6, [[0, 5.5], [10, 4], [24, 4]], TRIM, 0.05, false);
    f.lathe(0, 0, 8, [[21, 6], [22, 16], [28, 13], [35, 5], [36, 0]], cap, 0.05);
    lit(f, 0.75, () => {
      for (let i = 0; i < 4; i += 1) {
        const a = i * 1.7 + v * 6;
        f.blob(Math.cos(a) * 10, 29, Math.sin(a) * 10, 2.2, 1.6, 2.2, [0xbff5e2, 0xa5ecd6], 0);
      }
    });
  });
  one(0, -2, 1 + v * 0.3);
  one(11, 9, 0.5);
  one(-10, 8, 0.38);
};

const log: PropArt = (f, _v, p) => {
  f.bar([-28, 10, 2], [28, 9, -2], 19, p.bark, 16);
  f.bar([4, 14, 0], [10, 28, 6], 5, p.bark, 2.5);
  f.box(29, 3, -2, 2, 12, 12, STRAW);
  f.blob(-10, 19, 0, 10, 3, 7, p.leaf2, 0.2);
};

const stump: PropArt = (f, v, p) => {
  f.lathe(0, 0, 7, [[0, 14], [6, 10.5], [16 + v * 6, 10]], [p.bark, p.bark, STRAW], 0.06);
};

const pillar: PropArt = (f, v) => {
  f.box(0, 0, 0, 24, 6, 24, STONE);
  f.lathe(0, 0, 7, [[6, 9.5], [26 + v * 22, 8.5]], STONE, 0.05);
  if (v > 0.5) f.box(0, 26 + v * 22, 0, 22, 6, 22, STONE);
  else f.blob(12, 4, 10, 6, 5, 6, STONE);
};

function crystals(f: Facets, v: number, scale: number, count: number): void {
  f.at(0, 0, 0, v * 6.28, scale, () => {
    lit(f, 0.62, () => {
      f.cast = true;
      f.crystal(0, -3, 0, 7, 40 + v * 12, 4, -3, PSI);
      for (let i = 1; i < count; i += 1) {
        const a = i * 2.1;
        const r = 7 + (i % 2) * 3;
        f.crystal(Math.cos(a) * r, -3, Math.sin(a) * r, 4.4, 16 + ((i * 7) % 13), Math.cos(a) * 9, Math.sin(a) * 9, PSI);
      }
    });
  });
}

const crystal: PropArt = (f, v, p) => {
  crystals(f, v, 0.85 + v * 0.25, 4);
  f.blob(0, 0, 0, 14, 5, 13, p.rock, 0.2);
};
const bigCrystal: PropArt = (f, v, p) => {
  crystals(f, v, 1.9, 7);
  f.blob(0, 0, 0, 30, 9, 28, p.rock, 0.2);
};

const wreckTractor: PropArt = (f, v, p) => {
  f.at(0, -4, 0, v * 6.28, 1, () => f.tilt(0.12, 0.42, () => tractorBody(f, RUST)));
  f.blob(16, 2, 18, 10, 7, 9, p.rock);
};

const wreckCombine: PropArt = (f, v, p) => {
  f.at(0, 0, 0, v < 0.5 ? 0 : Math.PI, 1, () => f.tilt(-0.07, 0.1, () => {
    f.box(0, 14, 0, 62, 36, 50, RUST, 0.92);
    f.box(18, 48, -4, 26, 24, 34, [0x6d3d35, 0x5f362f], 0.86);
    f.box(18, 52, 13, 18, 13, 3, 0x262230);
    f.box(-18, 49, 0, 24, 9, 40, METAL, 1.15);
    f.bar([-20, 54, 12], [-54, 76, 26], 8, RUST, 6);
    for (const s of [-1, 1]) wheel(f, 14, 17, 27 * s, 18, 11);
    wheel(f, -24, 11, 25, 11, 8);
    f.at(46, 14, 0, 0, 1, () => f.tilt(0, Math.PI / 2, () => f.lathe(0, 0, 6, [[-46, 12], [46, 12]], METAL)));
    for (let i = -4; i <= 4; i += 1) f.bar([48, 14, i * 10.5], [66, 5, i * 10.5], 4, METAL, 1);
  }));
  f.blob(-44, 3, 20, 14, 10, 12, p.rock);
  f.at(-40, 0, -18, 0, 1, () => crystals(f, v, 0.9, 3));
};

const wreckSilo: PropArt = (f, v, p) => {
  f.at(-66, 21, 0, 0, 1, () => f.tilt(-Math.PI / 2 + 0.05, 0, () => f.at(0, 0, 0, 0, 1, () => {
    f.lathe(0, 0, 9, [[0, 25], [40, 26], [42, 28], [46, 25], [92, 24]], METAL, 0.05);
    f.lathe(0, 0, 9, [[92, 27], [116, 11], [124, 0]], RUST, 0.06);
  })));
  f.box(-68, 6, 0, 3, 34, 34, 0x231d29, 0.8);
  f.blob(20, 2, 26, 15, 9, 10, p.rock);
  f.at(-30, 0, 22, 0, 1, () => crystals(f, v, 0.8, 3));
};

export const PROP_ART: Record<string, PropArt> = {
  barn, silo, coop, windmill, tractor, hay, haystack, trough, crate, barrel, well, cart, scarecrow, rock, boulder,
  mill, press, mushroom, log, stump, pillar, bigtree: bigTree, crystal, bigcrystal: bigCrystal,
  'wreck-tractor': wreckTractor, 'wreck-combine': wreckCombine, 'wreck-silo': wreckSilo
};

export function propArt(kind: string, biome: BiomeId): PropArt | undefined {
  if (kind === 'tree') return biome === 'wood' ? leaningTree : farmTree;
  return PROP_ART[kind];
}

/** Cheap stand-in for the woods nobody will ever reach. */
export function farTree(f: Facets, v: number, p: Palette, biome: BiomeId): void {
  if (biome === 'crater') {
    f.lathe(0, 0, 4, [[-4, 9 + v * 10], [18 + v * 40, 4 + v * 5], [30 + v * 62, 0]], p.cliff, 0.25);
    return;
  }
  const leaf = v < 0.7 ? p.leaf : p.leaf2;
  f.at(0, 0, 0, 0, 1, () => {
    f.lathe(0, 0, 6, [[8, 11], [18, 22 + v * 8], [40, 17 + v * 6], [54 + v * 16, 0]], leaf, 0.16);
    f.bar([0, 0, 0], [0, 14, 0], 7, p.bark);
  }, biome === 'wood' ? LEAN[0] : 0, biome === 'wood' ? LEAN[1] : 0);
}

/** Fills a wall tile that has no prop of its own. */
export function filler(f: Facets, v: number, p: Palette, biome: BiomeId, deep: boolean): void {
  if (biome === 'crater') {
    f.blob(0, 4, 0, 19, deep ? 34 + v * 26 : 18 + v * 14, 18, p.cliff, 0.2);
    return;
  }
  if (deep) {
    propArt('tree', biome)?.(f, v, p);
    return;
  }
  if (v < 0.22) {
    rock(f, v * 4, p);
    return;
  }
  f.sway = 0.08;
  const leaf = biome === 'farm' ? TREE_GREENS : v < 0.6 ? p.leaf2 : p.leaf;
  f.blob(0, 9, 0, 18, 13 + v * 7, 17, leaf, 0.2);
  if (v > 0.5) f.blob(9, 6, 9, 10, 9, 9, leaf, 0.2);
  f.sway = 0;
}
