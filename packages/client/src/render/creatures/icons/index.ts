import { CLASS_COLORS, MUTATIONS, SKILL_NODES, type ClassId, type Rarity } from '@starbuds/shared';

import * as G from './glyphs';
import { ngon, type P, Pen, shade, star } from './pen';

const { C } = G;
/** Lighter than the hero's fur, so the wings hold up at 40 px on a dark button. */
const WING = 0x8374cc;
const RARITY_COLOR: Record<Rarity, number> = { common: 0xb8c49a, rare: 0x58b0ff, epic: 0xffb52e };
const HEN = CLASS_COLORS.hen;
const FROG = CLASS_COLORS.frog;
const BAT = CLASS_COLORS.bat;
const SNAKE = CLASS_COLORS.snake;

type Draw = (p: Pen) => void;
const crossed = (p: Pen, a: Draw, b: Draw, scale = 0.82) => {
  p.at(-6, 0, scale, -0.62, () => a(p));
  p.at(6, 0, scale, 0.62, () => b(p));
};
const plus = (p: Pen, x: number, y: number, r: number, hex: number) => p.at(x, y, r / 10, 0, () =>
  p.slab([[-3.6, -10], [3.6, -10], [3.6, -3.6], [10, -3.6], [10, 3.6], [3.6, 3.6], [3.6, 10], [-3.6, 10], [-3.6, 3.6], [-10, 3.6], [-10, -3.6], [-3.6, -3.6]], hex, 2.2));
const bad: Draw = (p) => {
  for (const s of [-1, 1]) p.fill([[s * 4, -3], [s * 15, -9], [s * 15, -1], [s * 5, 4]], shade(0xffe08a, 0.1));
};
const nest: Draw = (p) => {
  for (let i = 0; i < 9; i++) p.tube([[-34 + i * 3, 14 + (i % 3) * 5], [0, 24 + (i % 4) * 4], [34 - ((i * 5) % 9) * 2, 12 + ((i * 2) % 3) * 5]], 2.6, i % 2 ? C.straw : C.wood);
};

const ICONS: Record<string, Draw> = {
  /* Abilities */
  'hen.primary': (p) => {
    p.tube([[-40, 26], [-22, 16], [-4, 6]], (t) => 1 + t * 9, HEN);
    p.orb(10, -4, 21, HEN);
  },
  'hen.secondary': (p) => {
    p.arc(40, 4, HEN, 0.05, 0.45);
    p.arc(40, 4, HEN, 0.55, 0.95);
    p.at(0, 0, 0.82, 0.12, () => {
      G.egg(p, C.bone);
      p.tube([[-22, 2], [-10, 10], [-2, 0], [8, 10], [22, 0]], 2.4, HEN);
    });
  },
  'hen.dash': (p) => {
    p.at(4, -4, 0.95, -0.3, () => G.wing(p, 0xc8743a));
    for (const y of [14, 24, 34]) p.tube([[-38 + y * 0.4, y], [-8 + y * 0.3, y - 4]], (t) => 2.6 * t, HEN);
  },
  'hen.ultimate': (p) => {
    p.at(16, -20, 0.5, 0, () => G.meteor(p, HEN));
    p.at(-20, -14, 0.42, 0, () => G.meteor(p, HEN));
    p.at(2, 12, 0.78, 0, () => G.meteor(p, HEN));
  },
  'frog.primary': (p) => {
    p.at(4, 4, 0.86, 0, () => G.skull(p, C.bone));
    p.tube([[2, -30], [-4, -18], [4, -12], [-2, -2]], (t) => 3.4 * (1 - t * 0.7), FROG);
    p.at(-2, 2, 1, 0, () => G.spear(p, C.steel));
  },
  'frog.secondary': (p) => {
    for (const y of [-18, 0, 18]) p.tube([[-46, y], [-20, y]], (t) => 3.6 * t, FROG);
    p.at(10, 0, 0.88, 0, () => G.shield(p, C.bronze));
    p.at(10, 0, 1.1, Math.PI / 2, () => G.chevron(p, FROG));
  },
  'frog.dash': (p) => {
    p.arc(30, 3.4, FROG, 0.54, 0.96);
    p.at(0, 6, 0.8, 0, () => G.frog(p, C.frog));
  },
  'frog.ultimate': (p) => {
    G.ghostly(p, 0.6, () => p.at(-22, -16, 0.5, 0, () => G.frog(p, FROG)));
    G.ghostly(p, 0.6, () => p.at(22, -16, 0.5, 0, () => G.frog(p, FROG)));
    p.at(0, 12, 0.86, 0, () => G.frog(p, FROG));
  },
  'bat.primary': (p) => {
    for (const a of [-0.62, 0, 0.62]) p.at(Math.sin(a) * 16, 12, 0.86, a, () => G.dagger(p, BAT));
  },
  'bat.secondary': (p) => {
    // Stooping out of one rift and into the next.
    p.at(0, 30, 1, 0, () => p.arc(33, 5.5, BAT, 0, 1, 0.34));
    p.fill(ngon(9, 25, 0, 0.28).map(([x, y]): P => [x, y + 30]), shade(0x1c1030, 0));
    for (const f of [(d: () => void) => d(), (d: () => void) => p.flip(d)]) f(() =>
      p.gem([[3, 8], [12, -4], [20, -44], [30, -30], [40, -34], [34, -10], [20, 10], [8, 20]], WING, [20, -8]));
    p.gem([[-12, -8], [-10, 6], [0, 26], [10, 6], [12, -8], [0, -16]], WING, [0, -2], 0.3);
    p.fill([[-9, 0], [-2, 5], [-6, 9]], '#ffb060');
    p.fill([[9, 0], [2, 5], [6, 9]], '#ffb060');
  },
  'bat.dash': (p) => {
    for (const [x, y, l] of [[-46, 34, 30], [-46, 16, 24], [-24, 42, 26]]) p.tube([[x, y], [x + l, y - l * 0.55]], (t) => 4.2 * t, BAT);
    p.at(10, -8, 0.92, -0.42, () => G.bat(p, WING));
  },
  'bat.ultimate': (p) => {
    p.at(0, 0, 1, 0, () => G.crescent(p, BAT));
    for (const [x, y, s] of [[10, -4, 0.62], [-16, -22, 0.36], [24, -26, 0.32], [26, 20, 0.36], [-8, 24, 0.34]]) p.at(x, y, s, 0, () => G.bat(p, C.fur));
  },
  'snake.primary': (p) => {
    p.at(0, -8, 0.86, 0.2, () => G.rockGlyph(p, C.rock));
    for (const [x, r] of [[-26, 8], [28, 7]]) p.orb(x, 22, r, C.rockDark);
    p.at(0, 34, 1, 0, () => p.arc(36, 3, SNAKE, 0, 1, 0.24));
    p.tube([[-10, -22], [-2, -8], [-12, 4]], 2, SNAKE);
  },
  'snake.secondary': (p) => G.dome(p, SNAKE),
  'snake.dash': (p) => {
    p.tube(Array.from({ length: 13 }, (_, i): P => [-44 + i * 5.4, Math.sin(i * 1.05) * 11]), (t) => 2 + t * 6, C.green);
    p.at(24, 2, 0.7, 0, () => p.at(-10, 28, 1, 0, () => p.gem([[-10, -30], [4, -40], [24, -36], [32, -26], [26, -18], [4, -14], [-8, -18]], C.green)));
    for (const y of [22, 30]) p.tube([[-36, y], [4, y - 3]], (t) => 2.4 * t, SNAKE);
  },
  'snake.ultimate': (p) => {
    p.orb(0, 0, 19, 0x1c1026);
    p.arc(25, 5, SNAKE, 0, 1);
    p.at(0, 0, 1, -0.35, () => p.arc(42, 4, SNAKE, 0.02, 0.48, 0.3));
  },

  /* Oracle: storm */
  'hen.storm.1': (p) => {
    p.at(-4, 0, 0.95, 0, () => G.feather(p, 0xc8743a));
    p.at(18, 14, 0.5, 0, () => G.bolt(p, HEN));
  },
  'hen.storm.2': (p) => {
    p.at(0, 20, 0.55, 0, () => G.bolt(p, HEN));
    for (const [x, y, r] of [[-20, -10, 15], [18, -10, 15], [0, -18, 19]]) p.orb(x, y, r, 0x7486a8);
    bad(p);
  },
  'hen.storm.3': (p) => {
    p.gem(star(8, 40, 22), 0x2f8fa0, undefined, 0.3);
    p.at(0, 0, 0.9, 0, () => G.bolt(p, C.white));
  },
  'hen.storm.4': (p) => {
    p.gem([[-30, 14], [-24, -14], [0, -24], [26, -14], [32, 12], [14, 28], [-14, 28]], C.white, [0, 2], 0.2);
    p.orb(0, 2, 16, C.yolk);
    p.at(2, 0, 0.62, 0.1, () => G.bolt(p, HEN));
  },
  'hen.storm.5': (p) => {
    p.at(0, 0, 0.72, 0, () => G.eyeball(p, HEN));
    for (const a of [0, 0.33, 0.66]) p.at(0, 0, 1, a * Math.PI * 2, () => p.at(0, -36, 0.32, 0.9, () => G.bolt(p, C.white)));
    p.arc(40, 3.4, HEN, 0.08, 0.42);
    p.arc(40, 3.4, HEN, 0.58, 0.92);
  },
  /* Oracle: brood */
  'hen.brood.1': (p) => {
    p.at(0, -8, 0.72, 0, () => G.chick(p, HEN));
    p.gem([[-26, 8], [-14, 16], [-6, 6], [4, 16], [14, 6], [26, 12], [20, 32], [0, 38], [-20, 32]], C.bone, [-4, 24], 0.3);
  },
  'hen.brood.2': (p) => {
    p.at(-15, -8, 0.5, 0, () => G.egg(p, C.bone));
    p.at(15, -8, 0.5, 0, () => G.egg(p, C.bone));
    p.at(0, -10, 0.56, 0, () => G.egg(p, HEN));
    nest(p);
  },
  'hen.brood.3': (p) => {
    p.at(0, 0, 0.95, 0, () => G.shield(p, C.leather));
    p.at(0, -2, 0.56, 0, () => G.egg(p, C.bone));
  },
  'hen.brood.4': (p) => {
    for (let i = 0; i < 5; i++) p.at(0, 0, 1, (i / 5) * Math.PI * 2, () => {
      p.tube([[0, -10], [0, -20]], (t) => 3 * t, HEN);
      p.at(0, -30, 0.34, 0, () => G.egg(p, C.bone));
    });
    p.gem(star(6, 14, 7), HEN);
  },
  'hen.brood.5': (p) => {
    p.at(0, 4, 0.72, 0, () => G.chick(p, C.yolk));
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (1.1 + i * 0.2);
      p.at(Math.cos(a) * 38, 6 + Math.sin(a) * 38, 1, 0, () => p.gem(star(4, i === 2 ? 11 : 8, 3.5), HEN));
    }
  },
  /* Oracle: foresight */
  'hen.foresight.1': (p) => {
    p.orb(0, 2, 26, C.ink);
    p.gem(ngon(9, 24).map(([x, y]): P => [x, y + 2]), C.yolk, [-4, -4], 0.2);
    p.fill(ngon(8, 12).map(([x, y]): P => [x, y + 2]), shade(C.ink, 0));
    p.fill([[-8, -8], [-2, -8], [-2, -2], [-8, -2]], '#fff');
    p.slab([[-34, -26], [30, -14], [30, -5], [-34, -14]], 0xc8743a, 3);
  },
  'hen.foresight.2': (p) => {
    for (const x of [-16, 14]) p.at(x, 0, 1, 0, () => p.arc(24, 4, C.bronze));
    p.tube([[-46, 14], [30, -10]], 3.4, HEN);
    p.at(34, -11, 1, 1.26, () => p.gem([[-9, 6], [0, -14], [9, 6]], C.white));
  },
  'hen.foresight.3': (p) => {
    G.ghostly(p, 0.45, () => p.at(-14, 0, 0.7, 0, () => G.eyeball(p, HEN)));
    p.at(10, 0, 0.78, 0, () => G.eyeball(p, HEN));
    p.at(0, 0, 1, 0, () => p.arc(42, 3.4, HEN, 0.1, 0.4));
    p.gem([[-42, 6], [-28, 16], [-42, 26]], HEN);
  },
  'hen.foresight.4': (p) => {
    p.at(0, 0, 0.94, 0, () => G.hourglass(p, HEN));
    p.at(22, 18, 0.4, 0, () => G.egg(p, C.bone));
  },
  'hen.foresight.5': (p) => {
    p.gem(star(12, 42, 30), C.gold, undefined, 0.3);
    p.at(0, 0, 0.66, 0, () => G.eyeball(p, HEN));
  },

  /* Breaker: quake */
  'frog.quake.1': (p) => {
    p.at(0, 26, 1, 0, () => [16, 28, 40].forEach((r, i) => p.arc(r, 4 - i * 0.7, FROG, 0, 1, 0.3)));
    p.at(4, -8, 0.7, Math.PI * 0.75, () => G.spear(p, C.steel));
  },
  'frog.quake.2': (p) => {
    for (const s of [0, 1]) (s ? (f: () => void) => p.flip(f) : (f: () => void) => f())(() => p.at(18, 6, 0.62, 0.1, () => G.boot(p, C.leather)));
    p.at(-34, -22, 0.5, -Math.PI / 2, () => G.chevron(p, FROG));
    p.at(34, -22, 0.5, Math.PI / 2, () => G.chevron(p, FROG));
  },
  'frog.quake.3': (p) => G.crackGlyph(p, FROG),
  'frog.quake.4': (p) => {
    G.waves(p, FROG);
    p.at(0, 16, 0.62, 0, () => G.fist(p, C.frog));
  },
  'frog.quake.5': (p) => {
    p.orb(0, 0, 32, 0x4a7486);
    p.gem([[-26, -12], [-10, -26], [4, -18], [0, -2], [-14, 6]], C.green);
    p.gem([[6, 2], [22, -8], [26, 8], [12, 24]], C.green);
    p.tube([[-6, -34], [4, -16], [-6, -2], [6, 12], [-2, 34]], 3, FROG);
  },
  /* Breaker: frenzy */
  'frog.frenzy.1': (p) => {
    p.at(0, 6, 0.9, 0, () => G.frog(p, C.red));
    for (const s of [-1, 1]) p.tube([[s * 26, -26], [s * 32, -36], [s * 24, -42]], (t) => 4 * (1 - t) + 0.6, C.white);
  },
  'frog.frenzy.2': (p) => {
    G.ghostly(p, 0.8, () => p.at(0, 12, 0.95, 0, () => G.gust(p, C.blood)));
    p.at(0, -6, 0.74, 0, () => G.skull(p, C.red));
  },
  'frog.frenzy.3': (p) => {
    p.at(0, 2, 0.95, 0, () => G.bowl(p, C.bronze));
    plus(p, 24, -26, 11, C.red);
  },
  'frog.frenzy.4': (p) => {
    p.at(4, 0, 1.15, Math.PI / 2, () => p.at(0, -14, 1, 0, () => G.chevron(p, FROG)));
    p.at(-14, 0, 1, Math.PI / 2, () => p.at(0, -4, 1, 0, () => G.chevron(p, C.red)));
    p.at(18, 0, 0.5, 0, () => G.skull(p, C.bone));
  },
  'frog.frenzy.5': (p) => {
    p.gem([[-40, 20], [-34, -6], [-18, -14], [18, -14], [34, -6], [40, 20], [26, 36], [-26, 36]], C.frog, [0, 8]);
    p.at(0, -16, 0.62, 0, () => G.frog(p, C.frog));
    p.at(-30, 20, 0.44, 0, () => G.fist(p, C.frog));
    p.at(30, 20, 0.44, 0, () => G.fist(p, C.frog));
    p.at(0, 18, 1, 0, () => p.gem([[0, -10], [9, 0], [0, 10], [-9, 0]], FROG));
  },
  /* Breaker: ironhide */
  'frog.ironhide.1': (p) => {
    for (const [x, y] of [[0, 18], [-18, 4], [18, 4], [0, -10], [-18, -24], [18, -24]]) p.at(x, y, 1, 0, () => p.slab([[-15, -13], [15, -13], [15, 3], [0, 15], [-15, 3]], C.frog, 4));
  },
  'frog.ironhide.2': (p) => {
    p.at(0, -9, 0.95, 0, () => G.thorn(p, C.moss));
    p.at(0, 14, 0.95, 0.25, () => G.thorn(p, C.green));
  },
  'frog.ironhide.3': (p) => {
    p.gem([[-30, -12], [-22, -26], [-6, -20], [6, -28], [24, -22], [32, -4], [24, 22], [-22, 24]], C.bronze, [-4, 0]);
    p.at(0, 2, 1.1, 0, () => bad(p));
    p.slab([[-14, 12], [14, 12], [14, 17], [-14, 17]], C.ink, 1);
    p.arc(41, 3.6, FROG, 0.55, 0.95);
  },
  'frog.ironhide.4': (p) => {
    p.gem([[-30, -28], [30, -28], [36, 0], [26, 14], [0, 14], [-14, 32], [-14, 13], [-32, 8]], C.bone, [0, -8], 0.2);
    p.gem([[-4, -22], [6, -22], [3, -2], [-1, -2]], FROG);
    p.gem(ngon(6, 4.6).map(([x, y]): P => [x + 1, y + 5]), FROG);
  },
  'frog.ironhide.5': (p) => {
    p.gem([[-40, 34], [-26, 2], [-12, -10], [0, -38], [14, -16], [28, 4], [40, 34]], C.rock, [-2, 2], 0.42);
    p.gem([[-9, -20], [0, -38], [11, -20], [3, -13], [-3, -18]], C.white, undefined, 0.2);
    p.at(0, 14, 1.1, 0, () => bad(p));
  },

  /* Shade: shadow */
  'bat.shadow.1': (p) => {
    // One solid bat, two flat echoes peeling off it.
    for (const [x, y, k, a] of [[-26, -36, 0.42, 0.45], [-14, -17, 0.6, 0.8]]) G.ghostly(p, a, () => p.at(x, y, k, 0, () => G.batShape(p, BAT)));
    p.at(8, 18, 0.88, 0, () => G.bat(p, WING));
  },
  'bat.shadow.2': (p) => {
    p.at(4, -6, 0.9, -0.35, () => G.wing(p, 0x6a5aa8));
    p.at(-4, 22, 0.6, 0, () => G.gust(p, BAT));
  },
  'bat.shadow.3': (p) => {
    p.gem(star(9, 42, 24), C.fire, undefined, 0.3);
    p.gem(star(9, 27, 16), C.yolk, undefined, 0.2);
    p.at(0, 0, 0.62, 0, () => G.bat(p, C.ink));
  },
  'bat.shadow.4': (p) => {
    p.arc(32, 3.4, BAT, 0, 1);
    for (let i = 0; i < 4; i++) p.at(0, 0, 1, (i * Math.PI) / 2, () => p.gem([[-3, -24], [0, -45], [3, -24]], BAT));
    p.at(0, 0, 0.56, 0, () => G.skull(p, C.bone));
  },
  'bat.shadow.5': (p) => {
    p.gem([[0, -40], [-22, -28], [-32, 0], [-30, 34], [-10, 28], [0, 36], [10, 28], [30, 34], [32, 0], [22, -28]], C.fur, [0, -20]);
    p.fill([[0, -24], [-16, -14], [-16, 6], [0, 16], [16, 6], [16, -14]], shade(0x140c1e, 0));
    for (const s of [-1, 1]) p.fill([[s * 3, -2], [s * 13, -8], [s * 11, 1]], shade(BAT, 0.4));
  },
  /* Shade: rend */
  'bat.rend.1': (p) => {
    G.claws(p, C.red);
    p.at(26, 24, 0.32, 0, () => G.drop(p, C.blood));
  },
  'bat.rend.2': (p) => {
    p.at(12, -4, 0.98, 0.7, () => G.dagger(p, C.steel));
    p.at(-14, 16, 0.8, -0.5, () => p.slab([[-26, -7], [26, -7], [26, 7], [-26, 7]], C.rock, 3));
    p.sparks(C.yolk, 5, 14, 24);
  },
  'bat.rend.3': (p) => {
    p.at(0, 0, 0.92, 0, () => G.heart(p, C.red));
    p.tube([[-10, -28], [-12, -42]], 5, C.blood);
    p.tube([[8, -26], [16, -40]], 4.4, C.blood);
    p.at(2, 4, 0.8, 0, () => p.tube([[-34, 0], [-14, 0], [-6, -16], [4, 16], [12, 0], [34, 0]], 2.2, C.white));
  },
  'bat.rend.4': (p) => {
    p.at(0, -8, 0.8, 0, () => G.drop(p, C.red));
    for (const s of [-1, 1]) p.at(s * 11, -30, 0.44, 0, () => G.tooth(p, C.bone));
    p.at(0, 30, 1, 0, () => p.arc(28, 3.6, C.blood, 0, 1, 0.26));
  },
  'bat.rend.5': (p) => {
    p.orb(0, 0, 35, C.red);
    p.at(2, 2, 0.74, 0, () => G.bat(p, C.ink));
  },
  /* Shade: fortune */
  'bat.fortune.1': (p) => {
    p.at(-4, 6, 0.66, 0, () => G.clover(p, C.green));
    p.at(0, 14, 1, 0, () => G.waves(p, BAT));
  },
  'bat.fortune.2': (p) => {
    p.at(-6, 6, 0.86, 0, () => G.sack(p, C.leather));
    p.at(18, -18, 0.48, 0.3, () => G.coin(p, C.gold));
    p.at(2, -30, 0.3, 0, () => G.coin(p, C.gold));
  },
  'bat.fortune.3': (p) => {
    p.at(-12, 10, 0.72, -0.15, () => G.die(p, C.bone));
    p.at(20, -16, 0.52, 0.3, () => G.die(p, BAT));
  },
  'bat.fortune.4': (p) => {
    p.gem([[-28, 38], [-28, -14], [-18, -32], [0, -38], [18, -32], [28, -14], [28, 38]], C.rock, [-6, -8]);
    p.at(0, -2, 1.3, 0.78, () => plus(p, 0, 0, 16, C.red));
  },
  'bat.fortune.5': (p) => {
    p.slab([[-40, -24], [40, -24], [40, 26], [-40, 26]], C.gold, 6, 0x3a2450);
    for (const x of [-22, 0, 22]) p.gem([[x - 8, -13], [x + 9, -13], [x + 9, -7], [x + 1, 16], [x - 6, 16], [x + 1, -5], [x - 8, -5]], C.red, [x + 2, -8]);
    for (const x of [-26, 0, 26]) p.gem(star(4, 8, 3).map(([a, b]): P => [a + x, b - 34]), BAT);
  },

  /* Warden: gravity */
  'snake.gravity.1': (p) => {
    p.at(0, 2, 0.62, 0, () => G.brain(p, 0xc98a98));
    p.slab([[-26, 26], [26, 26], [32, 38], [-32, 38]], C.steel, 3);
    for (const x of [-34, 34]) p.at(x, -4, 0.5, Math.PI, () => G.chevron(p, SNAKE));
  },
  'snake.gravity.2': (p) => {
    p.tube([[-44, 34], [-22, 18], [2, 0]], (t) => 11 * t, SNAKE);
    p.at(12, -8, 0.8, 0.3, () => G.rockGlyph(p, C.rock));
    for (const [x, y] of [[-12, 8], [-26, 20]]) p.at(x, y, 1, 0.64, () => p.arc(13, 2.6, C.bronze, 0, 1, 1));
  },
  'snake.gravity.3': (p) => {
    p.at(0, 0, 1, -0.4, () => p.arc(36, 2.8, SNAKE, 0, 1, 0.45));
    p.orb(0, 0, 11, SNAKE);
    p.at(-31, 13, 0.42, 0, () => G.rockGlyph(p, C.rock));
    p.at(31, -13, 0.42, 1, () => G.rockGlyph(p, C.rock));
  },
  'snake.gravity.4': (p) => {
    for (let i = 0; i < 3; i++) p.at(0, -34 + i * 15, 0.9 - i * 0.18, Math.PI, () => G.chevron(p, i === 2 ? C.white : SNAKE));
    p.gem([[-36, 26], [-18, 20], [0, 28], [18, 20], [36, 26], [28, 40], [-28, 40]], C.rockDark);
    p.orb(0, 20, 8, SNAKE);
  },
  'snake.gravity.5': (p) => G.vortex(p, SNAKE),
  /* Warden: harvest */
  'snake.harvest.1': (p) => G.berry(p, C.red),
  'snake.harvest.2': (p) => {
    p.at(0, 6, 0.86, 0, () => G.bowl(p, C.wood));
    p.at(-20, -26, 0.32, 0, () => G.heart(p, SNAKE));
    p.at(18, -28, 0.4, 0, () => G.heart(p, SNAKE));
  },
  'snake.harvest.3': (p) => {
    p.slab([[-38, -4], [38, -4], [44, 8], [-44, 8]], C.wood, 3);
    p.tube([[-28, 8], [-32, 36]], 4, C.wood);
    p.tube([[28, 8], [32, 36]], 4, C.wood);
    for (const x of [-24, 0, 24]) p.at(x, -16, 0.36, 0, () => G.bowl(p, x === 0 ? SNAKE : C.bronze));
  },
  'snake.harvest.4': (p) => {
    p.at(-12, 4, 0.78, -0.12, () => G.mushroom(p, 0x9a6ab0));
    p.at(18, 14, 0.52, 0.2, () => G.mushroom(p, SNAKE));
    p.sparks(SNAKE, 8, 26, 42);
  },
  'snake.harvest.5': (p) => {
    p.gem([[-34, -2], [-24, -20], [0, -26], [24, -20], [34, -2], [28, 24], [0, 32], [-28, 24]], C.fire, [-4, -4], 0.2);
    for (const x of [-20, 0, 20]) p.gem([[x - 9, -18], [x, -24], [x + 9, -18], [x + 11, 4], [x + 7, 26], [x - 7, 26], [x - 11, 4]], 0xe8792c, [x - 2, -4], 0.4);
    p.tube([[0, -22], [4, -34], [14, -40]], 4, C.moss);
    p.at(0, 4, 1.1, 0, () => bad(p));
  },
  /* Warden: rampart */
  'snake.rampart.1': (p) => {
    p.at(0, -4, 0.92, 0, () => G.dome(p, SNAKE));
    for (const x of [-24, 0, 24]) p.slab([[x - 4, -20], [x + 4, -20], [x + 4, 26], [x - 4, 26]], C.bronze, 1.8);
    p.slab([[-40, 20], [40, 20], [40, 30], [-40, 30]], C.bronze, 3);
  },
  'snake.rampart.2': (p) => {
    p.at(6, 0, 0.86, 0, () => G.mirror(p, 0x9fc4b0));
    p.tube([[-46, 24], [-6, 2]], 2.6, C.red);
    p.tube([[-6, 2], [-34, -20]], 3.2, SNAKE);
    p.at(-38, -23, 1, -0.9, () => p.gem([[-9, 6], [0, -13], [9, 6]], SNAKE));
  },
  'snake.rampart.3': (p) => {
    G.ghostly(p, 0.5, () => p.at(-12, 4, 0.86, 0, () => G.serpent(p, C.bone)));
    p.at(8, 0, 0.9, 0, () => G.serpent(p, C.green));
  },
  'snake.rampart.4': (p) => {
    p.at(0, 8, 0.74, 0, () => G.wall(p, C.rock));
    p.at(0, 14, 1.05, 0, () => G.waves(p, SNAKE));
  },
  'snake.rampart.5': (p) => {
    p.at(0, -4, 0.82, 0, () => G.house(p, C.moss));
    p.tube([[-40, 26], [-24, 36], [-6, 26], [12, 36], [28, 26], [40, 30]], (t) => 3 + 4 * Math.sin(t * Math.PI), C.green);
    p.arc(43, 2.8, SNAKE, 0.54, 0.96);
  },

  /* Mutations */
  'third-eye': (p) => {
    p.at(0, 14, 0.4, 0, () => p.at(-46, 0, 1, 0, () => G.eyeball(p, C.moss)));
    p.at(0, 14, 0.4, 0, () => p.at(46, 0, 1, 0, () => G.eyeball(p, C.moss)));
    p.at(0, -12, 0.66, Math.PI / 2, () => G.eyeball(p, 0xb26bff));
  },
  'swollen-lobe': (p) => {
    p.at(0, 0, 1, 0, () => G.brain(p, 0xe08a98));
    p.orb(17, -16, 17, 0xf06a7a);
  },
  twitch: (p) => {
    p.at(0, 0, 0.66, -0.12, () => G.eyeball(p, C.red));
    for (const s of [-1, 1]) for (const y of [-30, 18]) p.tube([[s * 8, y], [s * 15, y + 9], [s * 21, y - 1], [s * 28, y + 9], [s * 35, y]], 2.2, C.yolk);
  },
  'extra-hearts': (p) => {
    p.at(10, -6, 0.6, 0.2, () => G.heart(p, C.blood));
    p.at(-6, 6, 0.8, -0.1, () => G.heart(p, C.red));
    plus(p, 28, 24, 11, C.white);
  },
  'long-legs': (p) => {
    for (const [x, k] of [[-8, 0], [10, 14]]) {
      p.tube([[x, -40], [x + 10 + k * 0.4, -6], [x + k * 0.6, 30]], 3.2, C.fire);
      for (const a of [-10, 2, 14]) p.tube([[x + k * 0.6, 30], [x + k * 0.6 + a, 40]], (t) => 3 * (1 - t) + 0.4, C.fire);
    }
    p.gem([[-26, -44], [28, -44], [22, -26], [0, -20], [-20, -26]], 0xb8652b);
  },
  'wide-mind': (p) => {
    p.at(0, 0, 0.6, 0, () => G.brain(p, 0xc98a98));
    for (let i = 0; i < 4; i++) p.at(0, 0, 1, (i * Math.PI) / 2 + Math.PI / 4, () => p.at(0, -36, 0.5, 0, () => G.chevron(p, 0x6fd0c0)));
  },
  'quick-study': (p) => {
    p.gem([[0, -14], [-38, -22], [-38, 20], [0, 28]], C.white, [-18, 2], 0.2);
    p.gem([[0, -14], [38, -22], [38, 20], [0, 28]], C.bone, [18, 2], 0.2);
    p.tube([[0, -14], [0, 30]], 3, C.leather);
    p.at(0, -6, 0.62, 0, () => G.bolt(p, 0x58b0ff));
  },
  shell: (p) => G.shellGlyph(p, C.bone),
  lodestone: (p) => {
    p.at(0, 6, 0.86, Math.PI, () => G.magnet(p, C.red));
    for (const [x, y] of [[-10, 26], [10, 30], [0, 18]]) p.gem([[x, y - 7], [x + 5, y], [x, y + 7], [x - 5, y]], 0x7ae0d0);
  },
  'moss-coat': (p) => {
    p.gem([[-14, -34], [14, -34], [34, -22], [40, 6], [26, 10], [28, 36], [-28, 36], [-26, 10], [-40, 6], [-34, -22]], C.moss, [0, -4]);
    p.tube([[0, -30], [0, 34]], 2, C.leather);
    for (const [x, y] of [[-20, -14], [18, 0], [-14, 20], [20, 24], [22, -22]]) p.at(x, y, 0.24, 0, () => G.leafGlyph(p, 0x86b84a));
  },
  'extra-tail': (p) => {
    p.at(-10, 0, 0.82, -0.35, () => G.tail(p, 0xb5562a));
    p.flip(() => p.at(-10, 0, 0.82, -0.35, () => G.tail(p, 0xd07032)));
  },
  'split-thought': (p) => {
    p.tube([[0, 40], [0, 8]], 4.6, 0x58b0ff);
    for (const s of [-1, 1]) {
      p.tube([[0, 10], [s * 10, -6], [s * 22, -18]], (t) => 4.6 - t, 0x58b0ff);
      p.orb(s * 25, -24, 12, 0x58b0ff);
    }
  },
  'needle-mind': (p) => {
    p.at(4, 0, 0.62, 0, () => G.brain(p, 0xc98a98));
    p.tube([[-42, 38], [40, -38]], (t) => 3.6 * (1 - t) + 0.4, C.steel);
    p.at(-38, 34, 1, 0.8, () => p.arc(6, 2, C.steel, 0, 1));
  },
  'psi-leech': (p) => {
    p.tube(Array.from({ length: 12 }, (_, i): P => [Math.sin(i * 0.62 + 0.5) * 17 - 6 + i * 1.8, -36 + i * 5.8]), (t) => 3 + Math.sin(t * Math.PI) * 8, 0x8a4468);
    p.gem(ngon(8, 11).map(([x, y]): P => [x + 18, y + 30]), 0x7a3a5a);
    for (let i = 0; i < 5; i++) p.gem([[15 + Math.cos(i * 1.26) * 8, 30 + Math.sin(i * 1.26) * 8], [19 + Math.cos(i * 1.26 + 0.4) * 8, 30 + Math.sin(i * 1.26 + 0.4) * 8], [18, 30]], C.bone);
    p.at(30, 2, 0.3, 0, () => G.drop(p, C.red));
  },
  'hot-coals': (p) => {
    p.at(0, -8, 0.7, 0, () => G.flame(p, C.fire));
    for (const [x, y, r] of [[-22, 26, 13], [22, 26, 13], [0, 30, 14]]) {
      p.orb(x, y, r, 0x4a3038);
      p.tube([[x - 7, y - 2], [x, y + 3], [x + 6, y - 3]], 1.8, C.fire);
    }
  },
  'frost-breath': (p) => {
    for (let i = 0; i < 6; i++) p.at(0, 0, 1, (i / 6) * Math.PI * 2, () => {
      p.tube([[0, 0], [0, -38]], (t) => 4 - t * 2.6, C.ice);
      p.tube([[0, -20], [-10, -30]], (t) => 2.8 * (1 - t) + 0.4, C.ice);
      p.tube([[0, -20], [10, -30]], (t) => 2.8 * (1 - t) + 0.4, C.ice);
    });
    p.gem(ngon(6, 9), C.white);
  },
  volatile: (p) => {
    p.gem(star(10, 43, 27), C.fire, undefined, 0.3);
    p.at(0, 0, 0.72, 0, () => G.skull(p, C.bone));
  },
  'glass-skull': (p) => {
    G.ghostly(p, 0.85, () => p.at(0, 0, 0.98, 0, () => G.skull(p, 0x8fd8e8)));
    p.tube([[-14, -34], [-6, -20], [-14, -12], [-4, 0]], 1.6, C.white);
    p.tube([[-6, -20], [6, -16]], 1.3, C.white);
  },
  satellite: (p) => {
    p.at(0, 0, 1, 0.5, () => p.arc(40, 2.2, 0x58b0ff, 0, 1, 0.42));
    p.orb(0, 0, 14, C.moss);
    p.at(31, 24, 1, 0.5, () => p.gem([[0, -17], [8, -4], [4, 15], [-7, 8], [-8, -6]], 0x58b0ff));
  },
  grudge: (p) => {
    p.gem(star(14, 44, 33), C.blood, undefined, 0.25);
    p.at(0, 0, 0.72, 0, () => G.fist(p, 0xd08a5a));
  },
  echo: (p) => {
    for (const [i, a] of [[2, 0.3], [1, 0.55], [0, 1]]) G.ghostly(p, a, () => p.at(-12 + i * 13, 0, 0.78, 0, () => G.egg(p, i ? 0xffb52e : C.bone)));
    p.arc(43, 2.6, 0xffb52e, -0.12, 0.12);
  },
  'time-debt': (p) => {
    p.slab(ngon(10, 34, 0.5), C.gold, 6, C.white);
    p.tube([[0, 0], [0, -21]], 2.4, C.ink);
    p.tube([[0, 0], [14, 8]], 2.4, C.ink);
    p.at(0, -40, 1, 0, () => p.arc(6, 2.4, C.gold, 0, 1));
    p.at(24, 24, 1, 0, () => p.slab([[-13, -4], [13, -4], [13, 4], [-13, 4]], C.red, 2));
  },
  'chain-mind': (p) => {
    const nodes: P[] = [[0, -28], [-28, 16], [28, 16]];
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) p.tube([nodes[i], nodes[j]], 2.6, 0xffb52e);
    p.gem(ngon(6, 14), 0xffb52e);
    for (const [x, y] of nodes) p.at(x, y, 0.36, 0, () => G.brain(p, 0xe08a98));
  },
  'second-meteor': (p) => {
    p.at(14, -14, 0.62, 0, () => G.meteor(p, 0xffb52e));
    p.at(-8, 10, 0.9, 0, () => G.meteor(p, 0xffb52e));
  },
  overmind: (p) => {
    p.at(0, 10, 0.8, 0, () => G.brain(p, 0xe08a98));
    p.gem([[-26, -12], [-32, -38], [-14, -24], [0, -44], [14, -24], [32, -38], [26, -12]], C.gold, [0, -18]);
    p.at(0, 10, 0.42, 0, () => G.eyeball(p, 0xffb52e));
  },

  /* Silo */
  grain: (p) => {
    p.at(-14, 4, 0.8, -0.3, () => G.kernel(p, C.straw));
    p.at(14, 4, 0.8, 0.3, () => G.kernel(p, C.straw));
    p.at(0, 0, 0.95, 0, () => G.kernel(p, C.gold));
  },
  spite: (p) => crossed(p, () => p.at(0, 0, 1, Math.PI / 4, () => p.at(0, 0, 1, -Math.PI / 2, () => G.club(p, C.wood))), () => p.at(0, 0, 1, -Math.PI / 4, () => G.spear(p, C.steel)), 0.95),
  hooves: (p) => {
    G.hoof(p, C.steel);
    p.at(0, 14, 0.42, 0, () => G.drop(p, C.gold));
  },
  focus: (p) => {
    p.at(0, 34, 1, 0, () => p.arc(30, 3, 0x7ab0a8, 0, 1, 0.24));
    p.gem([[-28, 30], [-14, 12], [-14, -6], [0, -12], [14, -6], [14, 12], [28, 30], [0, 34]], 0xc8743a, [0, 10]);
    p.orb(0, -22, 13, C.white);
    p.tube([[-9, -21], [-3, -19]], 1.2, C.ink);
    p.tube([[3, -19], [9, -21]], 1.2, C.ink);
    p.gem([[0, -48], [4, -42], [0, -37], [-4, -42]], HEN);
  },
  clover: (p) => G.clover(p, C.green),
  reroll: (p) => {
    p.at(0, 0, 0.8, 0, () => G.card(p, C.red));
    p.arc(42, 3.4, C.gold, 0.02, 0.3);
    p.arc(42, 3.4, C.gold, 0.52, 0.8);
  },
  headstart: (p) => {
    p.at(6, -2, 0.92, 0, () => G.flag(p, C.red));
    for (const y of [6, 18, 30]) p.tube([[-44, y], [-20, y]], (t) => 2.8 * t, C.gold);
  },
  wind: (p) => {
    p.at(0, 0, 1, 0, () => G.gust(p, 0xbfe0e4));
    p.at(-20, -26, 0.34, 0, () => G.heart(p, C.red));
  }
};

function accent(id: string): number {
  const node = SKILL_NODES[id];
  if (node) return CLASS_COLORS[node.classId];
  const mutation = MUTATIONS[id];
  if (mutation) return RARITY_COLOR[mutation.rarity];
  return CLASS_COLORS[id.split('.')[0] as ClassId] ?? 0xe0a050;
}

function hash(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) & 0x7fffffff;
  return h;
}

export const ICON_IDS: readonly string[] = Object.keys(ICONS);

/** Transparent square icon. Pure 2D canvas, about a millisecond each; callers keep the canvas. */
export function drawIcon(id: string, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(size / 100, size / 100);
  ctx.translate(50, 50);
  const pen = new Pen(ctx, hash(id));
  const colour = accent(id);
  const capstone = SKILL_NODES[id]?.tier === 5;
  pen.halo(colour, 50, capstone ? 0.6 : 0.36);
  if (capstone) {
    // Capstones burn: a broken ring behind the glyph.
    for (let i = 0; i < 3; i++) pen.arc(46, 2.6, colour, i / 3 + 0.05, i / 3 + 0.28);
  }
  const draw = ICONS[id];
  if (draw) pen.at(0, 0, capstone ? 0.84 : 0.92, 0, () => draw(pen));
  else pen.gem(ngon(6, 24), colour);
  pen.sparks(colour, capstone ? 9 : 6, 40, 47);
  return canvas;
}
