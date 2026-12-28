import * as THREE from 'three';

import { Facets } from './facets';
import { createPoolMaterial } from './materials';
import { Pool } from './pool';
import { roundBale, windmillSails } from './props';

/** Facet value steps: multiplied by the instance colour they give every gem its cut. */
const CUT = [0xffffff, 0xe6e6e6, 0xcfcfcf, 0xf4f4f4, 0xbdbdbd];
function build(seed: number, draw: (f: Facets) => void): THREE.BufferGeometry {
  const f = new Facets(seed);
  draw(f);
  return f.shape();
}

/** Every instanced mesh in the world that is not a creature. All unit sized, facing +x. */
export class Shapes {
  readonly group = new THREE.Group();
  readonly gem: Pool;
  readonly orb: Pool;
  readonly rock: Pool;
  readonly blade: Pool;
  readonly bale: Pool;
  readonly junk: Pool;
  readonly chick: Pool;
  readonly chest: Pool;
  readonly berry: Pool;
  readonly sails: Pool;
  readonly streak: Pool;
  readonly beam: Pool;
  readonly flame: Pool;
  readonly dome: Pool;
  readonly ring: Pool;
  readonly puff: Pool;
  private readonly all: Pool[];
  private readonly solid = createPoolMaterial(false);
  private readonly glass = createPoolMaterial(true);

  constructor() {
    const { solid, glass } = this;
    this.gem = new Pool(build(3, (f) => {
      f.at(0, -1, 0, 0, 1, () => f.lathe(0, 0, 6, [[0, 0], [0.62, 0.5], [1.25, 0.46], [2, 0]], CUT));
    }), solid, 700);
    this.orb = new Pool(build(4, (f) => f.blob(0, 0, 0, 1, 1, 1, CUT, 0, 0)), solid, 260);
    this.rock = new Pool(build(5, (f) => f.blob(0, 0, 0, 1, 0.9, 1, [0x8a8079, 0x776d6b, 0x9a8f84, 0x685f62], 0.22)), solid, 160);
    this.blade = new Pool(build(6, (f) => {
      // Ridged leaf blade, tip forward.
      const [tip, back, l, r, up, down] = [[1, 0, 0], [-1, 0, 0], [0.1, 0, -0.32], [0.1, 0, 0.32], [0, 0.14, 0], [0, -0.14, 0]] as const;
      for (const m of [up, down]) {
        f.tri(tip, l, m, CUT, [0, 0, 0]);
        f.tri(tip, r, m, CUT, [0, 0, 0]);
        f.tri(back, l, m, CUT, [0, 0, 0]);
        f.tri(back, r, m, CUT, [0, 0, 0]);
      }
    }), solid, 420);
    this.bale = new Pool(build(7, (f) => f.at(0, -1, 0, 0, 1, () => roundBale(f, 1, 1.8))), solid, 40);
    this.junk = new Pool(build(8, (f) => {
      f.lathe(0, 0, 7, [[-1, 0.62], [-0.9, 0.7], [0.9, 0.7], [1, 0.62]], [0x9aa0a8, 0xb35a45, 0x8d939c]);
      f.lathe(0, 0, 7, [[-1.02, 0], [-1, 0.62]], 0x7d808b);
      f.at(0.1, 1, 0, 0, 1, () => f.box(0.4, 0, 0, 0.9, 0.08, 0.9, 0xb9bec6));
    }), solid, 60);
    this.chick = new Pool(build(18, (f) => {
      f.vary = 0.6;
      f.blob(0, 0.6, 0, 0.72, 0.62, 0.66, [0xffd75e, 0xf7c94b, 0xffe07c], 0.05);
      f.blob(0.42, 1.32, 0, 0.46, 0.44, 0.44, [0xffe07c, 0xffd75e], 0.04);
      f.tri([0.82, 1.4, -0.16], [0.82, 1.4, 0.16], [1.2, 1.26, 0], 0xf08a35, [0, -9, 0]);
      f.tri([0.82, 1.18, -0.14], [0.82, 1.18, 0.14], [1.2, 1.26, 0], 0xd9742a, [0, 9, 0]);
      for (const s of [-1, 1]) {
        f.box(0.72, 1.36, 0.27 * s, 0.16, 0.18, 0.12, 0x241c2e);
        f.tri([0.25, 0.85, 0.6 * s], [-0.5, 0.8, 0.62 * s], [-0.35, 0.4, 0.95 * s], 0xf0bd42, [0, 0.4, 0]);
      }
      f.tri([-0.55, 0.9, -0.25], [-0.55, 0.9, 0.25], [-1.1, 1.15, 0], 0xf0bd42, [0, 0, 0]);
    }), solid, 40);
    this.chest = new Pool(build(9, (f) => {
      f.box(0, 0, 0, 1.5, 0.75, 1, [0x7a5a41, 0x6e503a]);
      f.box(0, 0.75, 0, 1.56, 0.42, 1.06, [0x8a6446, 0x7a5a41], 0.78);
      for (const x of [-0.55, 0.55]) f.box(x, 0, 0, 0.18, 1.2, 1.1, [0xb98544, 0xa8783c], 0.9);
      f.glow = 0.9;
      f.box(0, 0.5, 0.52, 0.34, 0.36, 0.1, 0xffd36b);
      f.glow = 0;
    }), solid, 24);
    this.berry = new Pool(build(10, (f) => {
      for (const [x, y, z] of [[0, 0.5, 0], [0.7, 0.4, 0.3], [-0.5, 0.45, 0.6]]) f.blob(x, y, z, 0.55, 0.55, 0.55, [0xe0443f, 0xf05c4a, 0xc93a3c], 0.04);
      f.tri([0, 1, 0], [0.9, 1.5, 0.2], [0.3, 1.6, -0.5], 0x6fae4a, [0, -9, -9]);
      f.tri([0, 1, 0], [-0.8, 1.5, 0.1], [-0.2, 1.6, -0.5], 0x7dbd55, [0, -9, -9]);
    }), solid, 60);
    this.sails = new Pool(build(11, windmillSails), solid, 6);

    // Tail at the origin, fading back along -x: trails, lightning and beams.
    this.streak = new Pool(build(12, (f) => {
      f.vary = 0.4;
      for (const [y, z] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) {
        f.quad([0, y, z], [0, -z, y], [-1, -z * 0.08, y * 0.08], [-1, y * 0.08, z * 0.08], CUT, [-0.5, 0, 0]);
      }
    }), glass, 700, 24);
    // Even-width bar from the origin to +x: lightning, sweeping beams, light columns.
    this.beam = new Pool(build(17, (f) => {
      f.vary = 0.2;
      for (const [y, z] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) {
        f.quad([0, y, z], [0, -z, y], [1, -z, y], [1, y, z], 0xffffff, [0.5, 0, 0]);
      }
    }), glass, 320, 23);
    this.flame = new Pool(build(13, (f) => {
      f.lathe(0, 0, 5, [[0, 0.28], [0.35, 0.5], [0.85, 0.3], [1.5, 0]], CUT, 0.12, false);
      f.at(0.32, 0.1, 0.1, 0, 0.55, () => f.lathe(0, 0, 4, [[0, 0.3], [0.4, 0.4], [1.3, 0]], CUT, 0.1, false));
    }), glass, 260, 22);
    this.dome = new Pool(build(14, (f) => {
      const rows = [[0, 1], [0.38, 0.93], [0.71, 0.7], [0.93, 0.37], [1, 0]] as const;
      f.lathe(0, 0, 12, rows, CUT, 0, false);
    }), glass, 16, 26);
    this.ring = new Pool(build(15, (f) => {
      // Broken torus band, standing in the xy plane: three uneven arcs, like the reference halos.
      for (const [from, to] of [[0.1, 2.5], [2.85, 4.3], [4.65, 6.05]]) {
        const n = Math.ceil((to - from) / 0.42);
        for (let i = 0; i < n; i += 1) {
          const [a, b] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
          const w = (t: number): number => 0.09 * Math.min(1, 0.35 + 2.2 * Math.min(t - from, to - t));
          const at = (t: number, k: number, z: number): [number, number, number] => [Math.cos(t) * (1 + k * w(t)), Math.sin(t) * (1 + k * w(t)), z * w(t)];
          const mid = at((a + b) / 2, 0, 0);
          f.quad(at(a, 1, 0), at(b, 1, 0), at(b, 0, 1), at(a, 0, 1), CUT, mid);
          f.quad(at(a, -1, 0), at(b, -1, 0), at(b, 0, 1), at(a, 0, 1), CUT, mid);
          f.quad(at(a, 1, 0), at(b, 1, 0), at(b, 0, -1), at(a, 0, -1), CUT, mid);
          f.quad(at(a, -1, 0), at(b, -1, 0), at(b, 0, -1), at(a, 0, -1), CUT, mid);
        }
      }
    }), glass, 60, 25);
    this.puff = new Pool(build(16, (f) => f.blob(0, 0, 0, 1, 0.8, 1, CUT, 0.14)), glass, 160, 21);

    this.all = [
      this.gem, this.orb, this.rock, this.blade, this.bale, this.junk, this.chick, this.chest, this.berry, this.sails, this.puff,
      this.flame, this.beam, this.streak, this.ring, this.dome
    ];
    for (const p of this.all) this.group.add(p.mesh);
  }

  /** Turns see-through shapes added from here on down (or, with 1, back up). */
  veil(k: number): void {
    this.puff.fade = this.flame.fade = this.beam.fade = this.streak.fade = this.ring.fade = this.dome.fade = k;
  }

  begin(): void {
    for (const p of this.all) p.begin();
  }

  end(): void {
    for (const p of this.all) p.end();
  }

  dispose(): void {
    for (const p of this.all) p.dispose();
    this.solid.dispose();
    this.glass.dispose();
  }
}
