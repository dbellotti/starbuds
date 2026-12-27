import { MAT, Sculpt, type Rig, type V2 } from '../kit';
import { BRONZE, BRONZE_LIGHT, INK, LEATHER, LEATHER_DARK, limb, rules, STEEL } from '../parts';

const SKIN = 0x589c33;
const SKIN_DARK = 0x37722e;
const LIP = 0xa5c653;
const HOOD = 0x2c6243;
const HOOD_DARK = 0x1f4735;
const CLOTH = 0x35724e;
const AMBER = 0xffc21f;

/** Bramble, the Breaker. */
export function buildFrog(): Rig {
  const s = new Sculpt(23);
  const skin = rules(SKIN, [(f) => f.ny < -0.35, SKIN_DARK]);
  s.bone('body', 'root', [0, 8, 0]);
  s.loft([
    { p: [-0.5, 5.5, 0], r: [4.2, 5] }, { p: [0, 8.5, 0], r: [6.6, 7.4], spin: 0.5 }, { p: [0.4, 13, 0], r: [6.6, 7.6] },
    { p: [0.4, 17, 0], r: [5.8, 7], spin: 0.5 }, { p: [0.4, 20, 0], r: [4.4, 5] }
  ], rules(CLOTH, [(f) => f.nx > 0.6 && f.y > 11, 0x3f8257]), { axis: 'y', n: 8 });
  s.band([0.1, 9, 0], [7.8, 8.4], 2.6, 1, LEATHER, { n: 8, spin: 0.5 });
  s.place({ at: [7.4, 9, 0], rot: [0, Math.PI / 2, 0] }, () => {
    s.plate([[-2.6, -1.9], [2.6, -1.9], [3, 0], [2.6, 1.9], [-2.6, 1.9], [-3, 0]], 1.4, BRONZE, { bevel: 0.25, face: BRONZE_LIGHT });
  });
  s.gem([9, 9, 0], 1.2, 1.7, 0xffffff, { mat: MAT.psi });
  s.place({ at: [0.4, 14, 0], rot: [-0.62, 0, 0] }, () => s.band([0, 0, 0], [7.6, 9.2], 2.4, 1, LEATHER, { n: 8, spin: 0.5 }));
  for (const [x, z, r] of [[6.4, 2.6, 0], [6.4, -2.6, 0], [0, 7.6, 1.5], [0, -7.6, -1.5]]) {
    s.place({ at: [x, 8, z], rot: [0, Math.PI / 2 - r, 0] }, () => {
      s.leaf([[-2.3, 0], [2.3, 0], [2.6, -4], [0, -6.4], [-2.6, -4]], 0.8, HOOD);
    });
  }

  s.sides((x) => {
    s.bone(`leg${x}`, 'root', [-1, 7.5, 5]);
    limb(s, [[-1, 8, 4.6], [3, 7.4, 8.6]], [3.2, 2.7], skin, 6);
    limb(s, [[3.2, 7.8, 8.6], [-0.2, 2, 8.6]], [2.4, 1.6], rules(LEATHER_DARK, [(f) => f.y > 5.6, SKIN]), 6);
    for (const a of [-0.5, 0.02, 0.55]) {
      const c = Math.cos(a), d = Math.sin(a);
      s.loft([
        { p: [-1, 1.5, 8.6], r: [1.6, 1.8] }, { p: [3.4 * c, 1.1, 8.6 + 3.4 * d], r: [1.1, 1.5] },
        { p: [6.6 * c, 0.6, 8.6 + 6.6 * d], r: [0.6, 1.3] }, { p: [7.8 * c, 0.2, 8.6 + 7.8 * d], r: [0, 0] }
      ], skin, { n: 4, spin: 0.5, capStart: false });
    }
  });

  s.bone('armL', 'body', [0.5, 17, -7]);
  s.place({ scale: [1, 1, -1] }, () => {
    limb(s, [[0.5, 17, 7], [0.4, 13, 11]], [2.6, 2.2], skin, 6);
    limb(s, [[0.4, 13.2, 10.8], [5.4, 11, 11.4]], [2.3, 1.7], skin, 6);
    s.place({ at: [3.4, 11.9, 11.2], rot: [0, 0, -1.95] }, () => s.band([0, 0, 0], [2.9, 2.9], 2.6, 0.9, LEATHER, { n: 6 }));
    s.ball([7, 10.4, 11.4], [2.2, 2, 2], skin, { rows: 3, n: 5 });
    // The big bronze shoulder: rim, dome, knuckle.
    s.place({ at: [0.4, 17.4, 8.6], rot: [0.62, 0, 0] }, () => {
      s.loft([
        { p: [0, -1.6, 0], r: [5.6, 5.4] }, { p: [0, 0, 0], r: [6.3, 6] }, { p: [0, 1, 0], r: [5.4, 5.2] },
        { p: [0, 3.6, 0], r: [3.8, 3.6], spin: 0.5 }, { p: [0, 5, 0], r: [0, 0] }
      ], rules(BRONZE, [(f) => f.y < 0.9, BRONZE_LIGHT], [(f) => f.nx > 0.5, 0xc9884a]), { axis: 'y', n: 7 });
    });
  });

  s.bone('armR', 'body', [0.5, 17, 7]);
  limb(s, [[0.5, 17, 6.6], [1, 12.8, 10.6]], [2.6, 2.1], skin, 6);
  limb(s, [[1, 13, 10.4], [7, 12, 11.4]], [2.2, 1.7], skin, 6);
  s.place({ at: [4.2, 12.6, 11], rot: [0, 0, -1.7] }, () => s.band([0, 0, 0], [2.9, 2.9], 2.6, 0.9, LEATHER, { n: 6 }));
  s.ball([8.2, 11.8, 11.6], [2.3, 2.1, 2.2], skin, { rows: 3, n: 5 });
  s.bone('spear', 'armR', [8.4, 11.8, 11.6]);
  s.loft([
    { p: [8.4, -1, 11.6], r: [0, 0] }, { p: [8.4, 1.6, 11.6], r: [0.95, 0.95] }, { p: [8.4, 33, 11.6], r: [0.9, 0.9] }
  ], 0x7a3f22, { axis: 'y', n: 5 });
  s.band([8.4, 31.5, 11.6], [1.7, 1.7], 3, 0.8, BRONZE, { n: 5 });
  s.gem([8.4, 34, 11.6], 1.6, 1.8, 0xffffff, { mat: MAT.psi });
  s.loft([
    { p: [8.4, 33.5, 11.6], r: [1, 0.7] }, { p: [8.4, 37, 11.6], r: [3, 1.1] }, { p: [8.4, 45, 11.6], r: [0, 0] }
  ], rules(STEEL, [(f) => f.nz > 0.3, 0xb9b4a4]), { axis: 'y', n: 4 });

  s.bone('head', 'body', [0.5, 19.5, 0]);
  // Lower jaw, then the skull above it: the seam between them is the frown.
  s.loft([
    { p: [-5, 21.4, 0], r: [2.6, 6] }, { p: [1, 20.6, 0], r: [2.8, 8.6] }, { p: [7, 20.6, 0], r: [2.3, 7.4] }, { p: [11, 21, 0], r: [1.2, 4.2] }
  ], LIP, { axis: 'x', n: 8, spin: 0.5 });
  s.loft([
    { p: [-7.5, 25, 0], r: [4, 5] }, { p: [-3, 25.8, 0], r: [5.6, 8.8], spin: 0.5 }, { p: [2.5, 25.6, 0], r: [5.4, 10.2] },
    { p: [7.5, 24.6, 0], r: [3.6, 8.6], spin: 0.5 }, { p: [11.4, 23.6, 0], r: [2.1, 5.2] }, { p: [13, 23, 0], r: [1, 2.6] }
  ], rules(SKIN, [(f) => f.ny > 0.75, 0x69ad3c], [(f) => f.ny < -0.2, SKIN_DARK]), { axis: 'x', n: 9, rough: 0.03 });
  s.sides(() => {
    s.place({ at: [12.2, 24.2, 1.5] }, () => s.ball([0, 0, 0], [0.5, 0.45, 0.4], INK, { rows: 2, n: 4, vary: 0 }));
    s.ball([4, 28.4, 6.2], [5.4, 5, 4.8], skin, { rows: 4, n: 8 });
    // Huge amber eye with a heavy lid.
    s.place({ at: [6, 28.7, 8.2], rot: [0, 0.72, 0] }, () => s.place({ rot: [-0.18, 0, 0] }, () => {
      const oct = (r: number): V2[] => Array.from({ length: 8 }, (_, i) => {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
      s.plate(oct(4.2), 1.3, SKIN_DARK, { bevel: 0.14 });
      s.place({ at: [0, 0, 1] }, () => s.plate(oct(3.5), 0.9, AMBER, { mat: MAT.glow, bevel: 0.2, face: 0xffd23a, vary: 0.4 }));
      s.place({ at: [0.5, 0, 1.8] }, () => s.plate([[1.1, 0], [0.7, 1.9], [0, 2.5], [-0.7, 1.9], [-1.1, 0], [-0.7, -1.9], [0, -2.5], [0.7, -1.9]], 0.3, INK, { vary: 0 }));
      s.place({ at: [-0.2, 1.1, 2.1] }, () => s.plate([[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]], 0.15, 0xffffff, { mat: MAT.glow, vary: 0 }));
      s.plate([[4.4, 1], [3.7, 3.4], [-0.4, 4.7], [-3.8, 3.9], [-4.2, 2.6]], 2.5, 0x4a8f2f, { bevel: 0.3 });
    }));
  });
  // Hood: thick-rimmed shell over crown and nape, tapering to a droopy point.
  s.loft([
    { p: [3.6, 27.2, 0], r: [3.6, 4.2] }, { p: [3.4, 27, 0], r: [6.4, 8.4] }, { p: [1.2, 25.8, 0], r: [8.4, 11.2] },
    { p: [-3.5, 25.4, 0], r: [8.9, 11.4], spin: 0.5 }, { p: [-8.5, 24.6, 0], r: [6.4, 8] }, { p: [-13, 23, 0], r: [2.8, 3.2], spin: 0.5 }, { p: [-16.5, 19.6, 0], r: [0, 0] }
  ], rules(HOOD, [(f) => f.ny < 0, HOOD_DARK], [(f) => f.ny > 0.8, 0x38764f]), { axis: 'x', n: 9, spin: 0.5, capStart: false });

  s.bone('cape', 'body', [-5, 19, 0]);
  s.sheet(
    [[-5, 21, -7], [-7.4, 21, -2.4], [-7.4, 21, 2.4], [-5, 21, 7]],
    [[-9, 6, -8.6], [-12, 3.6, -3.4], [-11.4, 6.4, 1.6], [-9.4, 3.4, 8]], HOOD, HOOD_DARK
  );
  return s.finish();
}
