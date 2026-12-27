import { ngon, type P, type Pen, shade, star } from './pen';

export const C = {
  bone: 0xeadcb6, steel: 0xa9a69c, bronze: 0xb8763a, wood: 0x7a4a2a, leather: 0x8a4c24, rock: 0x7b6d7c, rockDark: 0x574b5c,
  red: 0xd23a2f, blood: 0xa81f2c, gold: 0xf0b437, green: 0x5a9c34, moss: 0x4d6f3c, ink: 0x2a1c33, ice: 0x9fd8ff, fire: 0xff8a2c,
  purple: 0x6b4fa0, fur: 0x5e5598, frog: 0x5aa637, yolk: 0xffc23d, straw: 0xc79a4b, white: 0xf7f0dc
} as const;

type Glyph = (p: Pen, hex: number) => void;

export const bolt: Glyph = (p, hex) => {
  p.gem([[8, -40], [-20, 4], [-3, 5], [-12, 40], [21, -10], [4, -10], [18, -38]], hex, [1, -4]);
};
export const flame: Glyph = (p, hex) => {
  p.gem([[4, -40], [-6, -22], [-20, -4], [-23, 14], [-13, 32], [3, 37], [18, 30], [25, 12], [20, -8], [13, 6], [9, -14]], hex, [0, 14]);
  p.gem([[2, -8], [-9, 12], [-8, 25], [3, 32], [12, 24], [10, 10]], 0xffe9a0, [2, 20], 0.2);
};
export const shield: Glyph = (p, hex) => {
  p.slab([[-22, -34], [0, -38], [22, -34], [32, -24], [30, 4], [18, 24], [0, 38], [-18, 24], [-30, 4], [-32, -24]], C.gold, 8, hex);
};
export const egg: Glyph = (p, hex) => {
  p.gem([[0, -36], [-15, -25], [-25, -4], [-25, 14], [-14, 30], [0, 35], [14, 30], [25, 14], [25, -4], [15, -25]], hex, [-7, -8], 0.4);
};
export const feather: Glyph = (p, hex) => {
  p.gem([[26, -38], [8, -32], [-10, -14], [-18, 6], [-20, 24], [-6, 20], [2, 22], [6, 10], [16, 8], [16, -4], [26, -10]], hex, [2, -4]);
  p.tube([[-30, 40], [-18, 22], [2, -4], [22, -32]], (t) => 2.2 * (1 - t * 0.7), C.bone);
};
export const wing: Glyph = (p, hex) => {
  const quills: Array<readonly [P, P, number]> = [[[-26, 6], [30, -30], 9], [[-26, 10], [36, -10], 9], [[-24, 16], [32, 10], 8], [[-22, 20], [18, 26], 7]];
  for (const [a, b, w] of quills) p.tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 5], b], (t) => w * (1 - t * t * 0.95), hex);
  p.orb(-26, 8, 13, hex);
};
export const eyeball: Glyph = (p, hex) => {
  p.gem([[-40, 2], [-20, -17], [0, -23], [20, -17], [40, 2], [20, 18], [0, 23], [-20, 18]], C.white, [-4, -6], 0.22);
  p.orb(0, 0, 15, hex);
  p.fill(ngon(8, 7.5), shade(C.ink, 0));
  p.fill([[-6, -7], [-1, -7], [-1, -2], [-6, -2]], '#fff');
};
export const skull: Glyph = (p, hex) => {
  p.gem([[-20, -30], [0, -37], [20, -30], [30, -12], [27, 8], [16, 14], [14, 30], [-14, 30], [-16, 14], [-27, 8], [-30, -12]], hex, [-6, -14], 0.3);
  for (const s of [-1, 1]) p.fill([[s * 5, -4], [s * 18, -11], [s * 21, 2], [s * 12, 9], [s * 5, 6]], shade(C.ink, 0));
  p.fill([[0, 8], [-4, 16], [4, 16]], shade(C.ink, 0));
  for (const x of [-7, 0, 7]) p.fill([[x - 1, 21], [x + 1, 21], [x + 1, 30], [x - 1, 30]], shade(C.ink, 0.05));
};
export const heart: Glyph = (p, hex) => {
  p.gem([[0, 34], [-24, 12], [-33, -6], [-28, -24], [-14, -30], [0, -18], [14, -30], [28, -24], [33, -6], [24, 12]], hex, [-6, -8]);
};
export const spear: Glyph = (p, hex) => {
  p.tube([[-36, 38], [12, -14]], 3.6, C.wood);
  p.at(12, -14, 1, Math.PI / 4, () => {
    p.slab([[-6, -4], [6, -4], [5, 6], [-5, 6]], C.bronze, 2);
    p.gem([[-5, -4], [-12, -16], [0, -42], [12, -16], [5, -4]], hex, [-1, -15], 0.4);
  });
};
export const dagger: Glyph = (p, hex) => {
  p.gem([[0, -44], [-7, -28], [-6, 8], [6, 8], [7, -28]], hex, [-1.5, -16], 0.4);
  p.slab([[-15, 8], [15, 8], [15, 14], [-15, 14]], C.bronze, 2);
  p.tube([[0, 14], [0, 30]], 4, C.leather);
  p.orb(0, 33, 5, C.bronze);
};
export const fist: Glyph = (p, hex) => {
  p.gem([[-24, 2], [-20, 24], [-4, 32], [18, 28], [24, 8], [22, -8], [-22, -10]], hex, [-2, 10]);
  for (let i = 0; i < 4; i++) p.slab([[-24 + i * 12, -24], [-14 + i * 12, -26], [-13 + i * 12, -4], [-23 + i * 12, -3]], hex, 3);
  p.slab([[-26, 0], [0, -2], [4, 8], [-20, 13]], hex, 3);
};
export const meteor: Glyph = (p, hex) => {
  p.gem([[42, -42], [6, -22], [-16, 0], [2, 16], [24, -6]], C.fire, [6, -8], 0.3);
  p.gem([[38, -34], [8, -14], [-8, 2], [2, 10], [18, -8]], C.yolk, [6, -5], 0.2);
  p.orb(-12, 14, 21, C.rock);
  p.tube([[-24, 4], [-14, 12], [-18, 24]], 1.8, hex);
  p.tube([[-14, 12], [-2, 10], [2, 18]], 1.6, hex);
};
export const vortex: Glyph = (p, hex) => {
  p.orb(0, 0, 13, C.ink);
  for (let i = 0; i < 3; i++) p.at(0, 0, 1, (i / 3) * Math.PI * 2, () => {
    p.tube(Array.from({ length: 9 }, (_, k): P => {
      const a = k * 0.32;
      const r = 15 + k * 3.1;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }), (t) => 6.4 * (1 - t) + 0.4, hex);
  });
};
export const dome: Glyph = (p, hex) => {
  const c = p.ctx;
  c.save();
  c.globalAlpha = 0.55;
  p.gem([[-36, 20], [-34, -4], [-22, -24], [0, -32], [22, -24], [34, -4], [36, 20]], hex, [-6, -4], 0.4);
  c.restore();
  p.at(0, 20, 1, 0, () => p.arc(37, 4, hex, 0, 1, 0.3));
  p.fill(ngon(9, 20, 0, 0.26).map(([x, y]): P => [x, y + 20]), shade(hex, 0.35));
};
export const chick: Glyph = (p, hex) => {
  p.orb(0, 10, 23, hex, 21);
  p.orb(4, -14, 16, hex);
  p.gem([[17, -16], [32, -10], [17, -5]], C.fire);
  p.fill([[8, -20], [13, -20], [13, -12], [8, -12]], shade(C.ink, 0));
  p.fill([[5, -25], [15, -21], [15, -18], [5, -21]], shade(hex, -0.55));
  p.gem([[-14, 4], [4, 6], [-4, 20], [-22, 16]], hex, [-10, 10], 0.5);
  p.tube([[-5, 30], [-5, 38]], 1.8, C.fire);
  p.tube([[7, 30], [7, 38]], 1.8, C.fire);
};
export const bat: Glyph = (p, hex) => {
  for (const s of [0, 1]) (s ? (f: () => void) => p.flip(f) : (f: () => void) => f())(() =>
    p.gem([[4, -4], [20, -24], [44, -18], [36, -2], [38, 14], [26, 6], [18, 18], [10, 8]], hex, [22, -8]));
  p.gem([[-9, -26], [-4, -14], [4, -14], [9, -26], [13, -4], [8, 14], [0, 22], [-8, 14], [-13, -4]], hex, [0, -4], 0.3);
  p.fill([[-8, -7], [-2, -3], [-7, -1]], '#ffb060');
  p.fill([[8, -7], [2, -3], [7, -1]], '#ffb060');
};
/** Flat bat silhouette, for echoes and distant swarms. */
export const batShape: Glyph = (p, hex) => {
  const half: P[] = [[0, -13], [4, -14], [9, -26], [12, -12], [20, -24], [44, -18], [36, -2], [38, 14], [26, 6], [18, 18], [8, 14], [0, 22]];
  p.fill([...half, ...half.slice(1, -1).reverse().map(([x, y]): P => [-x, y])], shade(hex, 0));
};
export const frog: Glyph = (p, hex) => {
  p.gem([[-32, 4], [-26, -12], [-12, -16], [12, -16], [26, -12], [32, 4], [26, 20], [0, 28], [-26, 20]], hex, [0, 0]);
  p.gem([[-28, 12], [0, 16], [28, 12], [22, 22], [0, 28], [-22, 22]], 0xb6cc62, [0, 20], 0.2);
  for (const s of [-1, 1]) {
    p.orb(s * 19, -16, 12, hex);
    p.gem(ngon(8, 8.4).map(([x, y]): P => [x + s * 20, y - 15]), C.yolk, undefined, 0.2);
    p.fill([[s * 20 - 2, -20], [s * 20 + 2, -20], [s * 20 + 2, -10], [s * 20 - 2, -10]], shade(C.ink, 0));
    p.fill([[s * 6, -20], [s * 30, -29], [s * 30, -23], [s * 7, -16]], shade(hex, -0.35));
  }
};
export const serpent: Glyph = (p, hex) => {
  p.tube([[-36, 22], [-30, 34], [-8, 36], [16, 34], [24, 22], [12, 10], [-4, 0], [-8, -14], [0, -26]], (t) => 3 + Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.62) * 7.5, hex);
  p.gem([[-10, -30], [4, -40], [24, -36], [32, -26], [26, -18], [4, -14], [-8, -18]], hex, [8, -30]);
  p.fill([[12, -31], [19, -29], [18, -24], [12, -26]], shade(C.yolk, 0));
  p.tube([[30, -23], [40, -18]], 1.2, C.red);
};
export const rockGlyph: Glyph = (p, hex) => {
  p.gem([[-28, 6], [-22, -18], [-4, -28], [18, -24], [30, -4], [24, 20], [2, 28], [-20, 24]], hex, [-6, -8], 0.42);
};
export const boot: Glyph = (p, hex) => {
  p.gem([[-16, -34], [10, -34], [10, 4], [32, 14], [34, 28], [-18, 28], [-20, 4]], hex, [-4, 4]);
  p.slab([[-20, -38], [14, -38], [14, -27], [-20, -27]], C.bronze, 3);
  p.slab([[-20, 27], [36, 27], [36, 35], [-20, 35]], C.wood, 2);
};
export const drop: Glyph = (p, hex) => {
  p.gem([[0, -38], [-12, -14], [-22, 6], [-19, 24], [0, 35], [19, 24], [22, 6], [12, -14]], hex, [-5, 8], 0.42);
};
export const crescent: Glyph = (p, hex) => {
  const outer = Array.from({ length: 10 }, (_, i): P => [Math.cos(0.9 + i * 0.5) * 34, Math.sin(0.9 + i * 0.5) * 34]);
  const inner = Array.from({ length: 8 }, (_, i): P => [12 + Math.cos(5.05 - i * 0.54) * 26, -4 + Math.sin(5.05 - i * 0.54) * 26]);
  for (let i = 0; i < 9; i++) {
    const k = (v: number) => Math.min(7, Math.round((1 - v / 9) * 7));
    const a = inner[7 - k(9 - i)] ?? inner[7];
    const b = inner[7 - k(8 - i)] ?? inner[0];
    p.fill([outer[i], outer[i + 1], b, a], shade(hex, (outer[i][0] * -0.45 + outer[i][1] * -0.89) / 34 * 0.32 + (p.random() - 0.5) * 0.12));
  }
};
export const leafGlyph: Glyph = (p, hex) => {
  p.gem([[30, -36], [2, -30], [-20, -10], [-26, 16], [-18, 26], [8, 20], [26, -2]], hex, [2, -4]);
  p.tube([[-34, 38], [-16, 16], [16, -20]], (t) => 2.4 * (1 - t * 0.6), shade0(hex));
};
const shade0 = (hex: number): number => ((hex >> 1) & 0x7f7f7f) + 0x101010;
export const clover: Glyph = (p, hex) => {
  p.tube([[0, 4], [6, 24], [16, 40]], 2.4, C.moss);
  for (let i = 0; i < 4; i++) p.at(0, -4, 1, i * (Math.PI / 2) + Math.PI / 4, () => p.gem([[0, -3], [-13, -14], [-13, -26], [-4, -29], [0, -24], [4, -29], [13, -26], [13, -14]], hex, [0, -17]));
};
export const die: Glyph = (p, hex) => {
  p.fill([[-28, -14], [0, -30], [28, -14], [0, 2]], shade(hex, 0.3));
  p.fill([[-28, -14], [0, 2], [0, 34], [-28, 17]], shade(hex, -0.12));
  p.fill([[28, -14], [0, 2], [0, 34], [28, 17]], shade(hex, -0.38));
  const pip = (x: number, y: number) => p.fill(ngon(6, 3.8).map(([a, b]): P => [a + x, b + y]), shade(C.ink, 0));
  pip(0, -14);
  pip(-20, 0);
  pip(-14, 10);
  pip(-8, 21);
  for (const [x, y] of [[9, 6], [20, 0], [9, 22], [20, 15]]) pip(x, y);
};
export const hourglass: Glyph = (p, hex) => {
  p.gem([[-20, -30], [20, -30], [16, -14], [3, 0], [-3, 0], [-16, -14]], 0xbfe3e8, [-5, -18], 0.3);
  p.gem([[-20, 30], [20, 30], [16, 14], [3, 0], [-3, 0], [-16, 14]], 0xbfe3e8, [-5, 18], 0.3);
  p.gem([[-13, -15], [13, -15], [2, -1], [-2, -1]], hex, undefined, 0.2);
  p.gem([[-16, 29], [0, 14], [16, 29]], hex, undefined, 0.2);
  for (const y of [-34, 34]) p.slab([[-26, y - 5], [26, y - 5], [26, y + 5], [-26, y + 5]], C.bronze, 3);
};
export const brain: Glyph = (p, hex) => {
  for (const s of [-1, 1]) {
    p.orb(s * 13, -14, 15, hex);
    p.orb(s * 20, 4, 14, hex);
    p.orb(s * 11, 18, 13, hex);
  }
  p.tube([[0, -28], [-2, -10], [2, 6], [0, 30]], 1.6, shade0(hex));
};
export const coin: Glyph = (p, hex) => {
  p.slab(ngon(10, 32), hex, 6);
  p.gem(star(5, 17, 8), hex, undefined, 0.6);
};
export const crackGlyph: Glyph = (p, hex) => {
  p.gem([[-40, 8], [-24, -14], [8, -20], [36, -10], [42, 10], [22, 26], [-18, 28]], C.rockDark, [0, -2], 0.3);
  p.tube([[-34, 6], [-18, -2], [-8, 10], [6, -4], [16, 8], [36, 0]], (t) => 1 + Math.sin(t * Math.PI) * 4, hex);
  p.tube([[-8, 10], [-14, 24]], (t) => 3 * (1 - t), hex);
  p.tube([[6, -4], [12, -18]], (t) => 3 * (1 - t), hex);
};
export const thorn: Glyph = (p, hex) => {
  p.tube([[-38, 26], [-20, 6], [0, 10], [18, -10], [38, -22]], 4.4, hex);
  for (const [x, y, a] of [[-26, 10, -0.7], [-8, 12, 2.7], [6, 6, -0.4], [20, -6, 2.4], [28, -18, -0.5]]) p.at(x, y, 1, a, () => p.gem([[-5, 0], [0, -19], [5, 0]], C.bone, [0, -5]));
};
export const mushroom: Glyph = (p, hex) => {
  p.gem([[-8, 2], [8, 2], [11, 32], [-11, 32]], C.bone, [-2, 16], 0.25);
  p.gem([[-34, 4], [-28, -16], [-10, -30], [10, -30], [28, -16], [34, 4], [0, 10]], hex, [-5, -12]);
  for (const [x, y, r] of [[-14, -10, 5], [6, -18, 4], [18, -4, 4]]) p.fill(ngon(6, r).map(([a, b]): P => [a + x, b + y]), shade(C.bone, 0.1));
};
export const berry: Glyph = (p, hex) => {
  p.tube([[-10, 0], [-4, -22], [8, -36]], 2, C.moss);
  p.tube([[14, 4], [10, -16], [8, -36]], 2, C.moss);
  p.at(12, -30, 0.5, 0.9, () => leafGlyph(p, C.green));
  p.orb(-13, 14, 16, hex);
  p.orb(15, 18, 14, hex);
};
export const claws: Glyph = (p, hex) => {
  for (let i = 0; i < 3; i++) p.tube([[-22 + i * 18, -36 + i * 3], [-14 + i * 17, -6], [-28 + i * 17, 34 - i * 3]], (t) => 6 * Math.sin(t * Math.PI) + 0.3, hex);
};
export const wall: Glyph = (p, hex) => {
  for (let r = 0; r < 3; r++) for (let c = -1; c < 3; c++) {
    const x = -34 + c * 23 + (r % 2) * 11.5;
    const a = Math.max(-34, x), b = Math.min(34, x + 21);
    if (b - a > 5) p.slab([[a, -22 + r * 16], [b, -22 + r * 16], [b, -8 + r * 16], [a, -8 + r * 16]], hex, 2.6);
  }
};
export const shellGlyph: Glyph = (p, hex) => {
  for (let i = 0; i < 7; i++) {
    const a0 = -2.95 + i * 0.394, a1 = a0 + 0.394;
    const r = 35 + (i % 2) * 2;
    p.gem([[0, 28], [Math.cos(a0) * r, 8 + Math.sin(a0) * r], [Math.cos((a0 + a1) / 2) * (r + 4), 8 + Math.sin((a0 + a1) / 2) * (r + 4)], [Math.cos(a1) * r, 8 + Math.sin(a1) * r]], hex, undefined, 0.42);
  }
  p.slab([[-12, 24], [12, 24], [9, 34], [-9, 34]], hex, 2.5);
};
export const magnet: Glyph = (p, hex) => {
  p.tube([[-20, -30], [-22, 0], [-16, 20], [0, 28], [16, 20], [22, 0], [20, -30]], 8.5, hex);
  for (const s of [-1, 1]) p.slab([[s * 20 - 9, -38], [s * 20 + 9, -38], [s * 21 + 9, -24], [s * 21 - 9, -24]], C.steel, 2.5);
};
export const chevron: Glyph = (p, hex) => p.gem([[0, -20], [-22, 4], [-22, 18], [0, -4], [22, 18], [22, 4]], hex, [0, -8]);
export const tail: Glyph = (p, hex) => {
  p.tube([[-26, 36], [-6, 30], [6, 12], [2, -8], [6, -24], [22, -36]], (t) => 3 + Math.sin(Math.min(1, t * 1.05) * Math.PI) * 11, hex);
  p.gem([[2, -20], [14, -14], [24, -26], [22, -40], [8, -32]], C.white, undefined, 0.25);
};
export const bowl: Glyph = (p, hex) => {
  p.orb(-14, -6, 11, C.red);
  p.orb(4, -12, 12, C.green);
  p.orb(18, -5, 10, C.yolk);
  p.gem([[-36, 0], [36, 0], [26, 24], [12, 32], [-12, 32], [-26, 24]], hex, [-6, 12]);
};
export const sack: Glyph = (p, hex) => {
  p.gem([[-10, -18], [10, -18], [26, 2], [30, 22], [18, 35], [-18, 35], [-30, 22], [-26, 2]], hex, [-6, 8]);
  p.gem([[-10, -18], [-16, -34], [0, -28], [16, -34], [10, -18]], hex, [0, -23]);
  p.slab([[-12, -21], [12, -21], [12, -14], [-12, -14]], C.leather, 2);
};
export const house: Glyph = (p, hex) => {
  p.gem([[-22, -2], [22, -2], [22, 30], [-22, 30]], C.bone, undefined, 0.25);
  p.gem([[-32, 0], [0, -32], [32, 0]], hex, [0, -9]);
  p.fill([[-7, 30], [-7, 12], [0, 7], [7, 12], [7, 30]], shade(C.ink, 0));
};
export const mirror: Glyph = (p, hex) => {
  p.slab([[-20, -34], [20, -34], [28, -20], [28, 20], [20, 34], [-20, 34], [-28, 20], [-28, -20]], C.bronze, 6, hex);
  p.fill([[-14, 6], [6, -22], [14, -22], [-14, 18]], shade(hex, 0.55));
};
export const sprout: Glyph = (p, hex) => {
  p.gem([[-30, 34], [-20, 22], [20, 22], [30, 34]], C.wood, undefined, 0.3);
  p.tube([[0, 26], [-2, 4], [0, -12]], 3, hex);
  p.at(4, -12, 0.6, 0.15, () => p.at(26, -14, 1, 0, () => leafGlyph(p, hex)));
  p.flip(() => p.at(4, -4, 0.55, 0.15, () => p.at(26, -14, 1, 0, () => leafGlyph(p, hex))));
};
export const kernel: Glyph = (p, hex) => {
  p.tube([[0, 40], [0, -4]], 2.4, C.moss);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) p.at(s * 3, 12 - i * 13, 1, s * 0.6, () => p.gem([[0, 4], [-6, -6], [-3, -17], [3, -17], [6, -6]], hex, [-1, -6]));
  p.gem([[0, -26], [-6, -34], [0, -46], [6, -34]], hex);
};
export const hoof: Glyph = (p, hex) => {
  p.tube([[-22, 30], [-28, 8], [-24, -16], [0, -30], [24, -16], [28, 8], [22, 30]], 8.5, hex);
  for (const [x, y] of [[-26, 10], [-20, -14], [0, -28], [20, -14], [26, 10]]) p.fill([[x - 2, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x - 2, y + 2]], shade(C.ink, 0));
};
export const card: Glyph = (p, hex) => {
  p.at(-9, 3, 1, -0.24, () => p.slab([[-17, -27], [17, -27], [17, 27], [-17, 27]], C.bronze, 4, C.purple));
  p.at(9, 0, 1, 0.16, () => {
    p.slab([[-17, -27], [17, -27], [17, 27], [-17, 27]], C.bone, 4, C.white);
    p.gem([[0, -14], [10, 0], [0, 14], [-10, 0]], hex);
  });
};
export const flag: Glyph = (p, hex) => {
  p.tube([[-20, 40], [-20, -38]], 3, C.wood);
  p.gem([[-18, -34], [8, -38], [32, -28], [20, -16], [32, -4], [6, -8], [-18, -4]], hex, [0, -20]);
};
export const gust: Glyph = (p, hex) => {
  p.tube([[-38, -6], [4, -8], [20, -16], [16, -30], [4, -28]], (t) => 1.4 + 3.6 * Math.sin(t * Math.PI), hex);
  p.tube([[-30, 8], [14, 8], [34, 2], [34, -12], [24, -12]], (t) => 1.4 + 3.6 * Math.sin(t * Math.PI), hex);
  p.tube([[-36, 20], [2, 20], [16, 26], [12, 36], [2, 34]], (t) => 1.4 + 3.2 * Math.sin(t * Math.PI), hex);
};
export const club: Glyph = (p, hex) => {
  p.tube([[-34, 36], [6, -8]], 4.6, C.wood);
  p.at(14, -16, 1, 0.78, () => p.gem([[-14, 12], [-20, -4], [-13, -20], [4, -24], [18, -14], [20, 4], [12, 14]], hex, [-3, -7], 0.42));
};
export const tooth: Glyph = (p, hex) => p.gem([[-14, -30], [0, -26], [14, -30], [16, -8], [8, 12], [0, 34], [-8, 12], [-16, -8]], hex, [-4, -10], 0.34);
export const ghostly = (p: Pen, alpha: number, draw: () => void): void => {
  p.ctx.save();
  p.ctx.globalAlpha *= alpha;
  draw();
  p.ctx.restore();
};
/** Three stacked arcs: sound, tremor, shockwave. */
export const waves: Glyph = (p, hex) => {
  for (let i = 0; i < 3; i++) p.arc(16 + i * 12, 3.6 - i * 0.5, hex, 0.56, 0.94);
};
