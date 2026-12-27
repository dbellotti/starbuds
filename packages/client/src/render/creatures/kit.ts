/**
 * Code-first modelling kit. Everything is authored in model space: +X forward, +Y up, +Z the creature's right.
 * Parts are flat-shaded facets, each tagged with the bone that moves it. `finish()` bakes occlusion and packs buffers.
 */
import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];

/** How the shader treats a facet. Order matters: it is baked into the vertex data. */
export const MAT = {
  solid: 0,
  /** Always self-lit in its own colour. */
  glow: 1,
  /** Self-lit; turns hostile magenta when the creature is awakened. */
  eye: 2,
  /** Lit normally until awakened, then burns magenta. */
  crack: 3,
  /** Self-lit in the instance's psi colour, shaded by the vertex colour's brightness. */
  psi: 4
} as const;
export type MatId = (typeof MAT)[keyof typeof MAT];

/** Facet info handed to paint functions, in the part's local space. */
export interface Facet {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}
export type Paint = number | ((f: Facet) => number);

export interface PartOptions {
  mat?: MatId;
  /** Per-facet value/hue wobble. 1 = default. */
  vary?: number;
}

export interface Ring {
  p: V3;
  /** Half extents. axis 'x': [y, z]. axis 'y': [x, z]. axis 'path': [across, z-ish]. */
  r: V2;
  /** Rotation of the ring in facet steps. */
  spin?: number;
}

export interface LoftOptions extends PartOptions {
  axis?: 'x' | 'y' | 'path';
  n?: number;
  /** Vertex noise as a fraction of the ring radius. */
  rough?: number;
  /** 0 = ellipse, towards 1 = square. */
  square?: number;
  spin?: number;
  capStart?: boolean;
  capEnd?: boolean;
}

export interface Place {
  at?: V3;
  /** Radians, applied roll (x), then pitch (z), then yaw (y). */
  rot?: V3;
  scale?: number | V3;
}

export interface Bone {
  name: string;
  parent: number;
  pivot: V3;
}

export interface Rig {
  bones: Bone[];
  geometry: THREE.InstancedBufferGeometry;
  triangles: number;
  /** Facets sampled for death bursts: centre xyz + rgb (0..1), 6 floats each. */
  debris: Float32Array;
  height: number;
  index(name: string): number;
}

const tmpColor = new THREE.Color();
const hsl = { h: 0, s: 0, l: 0 };

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sculpt {
  readonly rng: () => number;
  private readonly bones: Bone[] = [{ name: 'root', parent: -1, pivot: [0, 0, 0] }];
  private readonly ghost = new Set<number>();
  private current = 0;
  private matrix = new THREE.Matrix4();
  private flip = false;
  /** 9 floats per triangle. */
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly mats: number[] = [];
  private readonly owner: number[] = [];

  private static coarse = false;
  readonly coarse = Sculpt.coarse;

  /** Runs a builder in low-detail mode: same authoring code, far fewer facets, no fissure detail. */
  static light(build: () => Rig): Rig {
    Sculpt.coarse = true;
    try {
      return build();
    } finally {
      Sculpt.coarse = false;
    }
  }

  constructor(seed: number) {
    this.rng = mulberry(seed);
  }

  /** Creates a bone. The pivot is in the current local space, so mirrored parts get mirrored pivots. */
  bone(name: string, parent: string, pivot: V3, options: { ghost?: boolean } = {}): void {
    const p = this.apply(pivot);
    this.bones.push({ name, parent: this.find(parent), pivot: p });
    this.current = this.bones.length - 1;
    if (options.ghost) this.ghost.add(this.current);
  }

  on(name: string): void {
    this.current = this.find(name);
  }

  /** Runs `draw` with a nested local transform. */
  place(t: Place, draw: () => void): void {
    const saved = this.matrix;
    const s = t.scale ?? 1;
    const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    const [rx, ry, rz] = t.rot ?? [0, 0, 0];
    const at = t.at ?? [0, 0, 0];
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(at[0], at[1], at[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YZX')),
      new THREE.Vector3(sx, sy, sz)
    );
    this.matrix = saved.clone().multiply(local);
    const flipped = this.flip;
    if (sx * sy * sz < 0) this.flip = !this.flip;
    draw();
    this.matrix = saved;
    this.flip = flipped;
  }

  /** Draws once per side. Author for the right side (+Z); the left is mirrored. */
  sides(draw: (suffix: 'R' | 'L', sign: 1 | -1) => void): void {
    const bone = this.current;
    draw('R', 1);
    this.current = bone;
    this.place({ scale: [1, 1, -1] }, () => draw('L', -1));
    this.current = bone;
  }

  loft(shape: Ring[], paint: Paint, o: LoftOptions = {}): void {
    const rings = this.coarse ? thin(shape) : shape;
    const n = this.coarse ? coarseSides(o.n ?? 7) : o.n ?? 7;
    const axis = o.axis ?? 'path';
    const rough = o.rough ?? 0.035;
    const power = 1 - (o.square ?? 0) * 0.7;
    const points: V3[][] = rings.map((ring, i) => {
      const [u, v] = this.ringFrame(rings, i, axis);
      if (ring.r[0] === 0 && ring.r[1] === 0) return [ring.p];
      return Array.from({ length: n }, (_, k) => {
        const a = ((k + (ring.spin ?? 0) + (o.spin ?? 0)) / n) * Math.PI * 2;
        const wob = 1 + (this.rng() - 0.5) * 2 * rough;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const cu = Math.sign(c) * Math.pow(Math.abs(c), power) * ring.r[0] * wob;
        const cv = Math.sign(s) * Math.pow(Math.abs(s), power) * ring.r[1] * wob;
        return [
          ring.p[0] + u[0] * cu + v[0] * cv, ring.p[1] + u[1] * cu + v[1] * cv, ring.p[2] + u[2] * cu + v[2] * cv
        ] as const;
      });
    });
    const first = rings[0].p;
    const last = rings[rings.length - 1].p;
    let invert = false;
    if (axis === 'x') invert = last[0] < first[0];
    if (axis === 'y') invert = last[1] > first[1];
    const quad = (a: V3, b: V3, c: V3, d: V3) => {
      if (this.rng() < 0.5) {
        this.tri(a, b, c, paint, o, invert);
        this.tri(a, c, d, paint, o, invert);
      } else {
        this.tri(b, c, d, paint, o, invert);
        this.tri(b, d, a, paint, o, invert);
      }
    };
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        if (a.length === 1 && b.length === 1) continue;
        if (a.length === 1) this.tri(a[0], b[k2], b[k], paint, o, invert);
        else if (b.length === 1) this.tri(a[k], a[k2], b[0], paint, o, invert);
        else quad(a[k], a[k2], b[k2], b[k]);
      }
    }
    const cap = (ring: V3[], centre: V3, turned: boolean) => {
      if (ring.length < 3) return;
      if (this.coarse) {
        for (let k = 1; k + 1 < n; k++) this.tri(ring[0], ring[k], ring[k + 1], paint, o, turned);
        return;
      }
      for (let k = 0; k < n; k++) this.tri(centre, ring[k], ring[(k + 1) % n], paint, o, turned);
    };
    if (o.capStart !== false) cap(points[0], first, !invert);
    if (o.capEnd !== false) cap(points[points.length - 1], last, invert);
  }

  /** Low-poly ellipsoid, poles on Y. */
  ball(at: V3, r: V3, paint: Paint, o: LoftOptions & { rows?: number } = {}): void {
    const rows = o.rows ?? 4;
    const rings: Ring[] = [];
    for (let i = 0; i <= rows; i++) {
      const a = -Math.PI / 2 + (i / rows) * Math.PI;
      const c = i === 0 || i === rows ? 0 : Math.cos(a);
      rings.push({ p: [at[0], at[1] + Math.sin(a) * r[1], at[2]], r: [r[0] * c, r[2] * c], spin: (i % 2) * 0.5 });
    }
    this.loft(rings, paint, { n: 7, rough: 0.05, ...o, axis: 'y' });
  }

  /** Flat ring around the Y axis: headbands, belts, bracers. */
  band(at: V3, r: V2, height: number, thick: number, paint: Paint, o: LoftOptions = {}): void {
    const [x, y, z] = at;
    const h = height / 2;
    if (this.coarse) {
      this.loft([{ p: [x, y - h, z], r }, { p: [x, y + h, z], r }, { p: [x, y + h, z], r: [r[0] - thick, r[1] - thick] }],
        paint, { rough: 0, ...o, axis: 'y', capStart: false, capEnd: false });
      return;
    }
    this.loft([
      { p: [x, y - h, z], r: [r[0] - thick, r[1] - thick] },
      { p: [x, y - h, z], r },
      { p: [x, y + h, z], r },
      { p: [x, y + h, z], r: [r[0] - thick, r[1] - thick] }
    ], paint, { rough: 0, ...o, axis: 'y', capStart: false, capEnd: false });
  }

  /** Two-sided ridged blade in the local XY plane: feathers, ears, combs, fins. `mid` is the raised point. */
  leaf(outline: V2[], thick: number, paint: Paint, o: PartOptions & { mid?: V2 } = {}): void {
    const pts = ccw(this.coarse ? trim(outline, 4) : outline);
    if (this.coarse) {
      for (let i = 1; i + 1 < pts.length; i++) {
        const [a, b, c] = [pts[0], pts[i], pts[i + 1]];
        this.tri([a[0], a[1], 0], [b[0], b[1], 0], [c[0], c[1], 0], paint, o, false);
        this.tri([a[0], a[1], 0], [c[0], c[1], 0], [b[0], b[1], 0], paint, o, false);
      }
      return;
    }
    const mid = o.mid ?? centroid(pts);
    const front: V3 = [mid[0], mid[1], thick];
    const back: V3 = [mid[0], mid[1], -thick];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.tri(front, [a[0], a[1], 0], [b[0], b[1], 0], paint, o, false);
      this.tri(back, [b[0], b[1], 0], [a[0], a[1], 0], paint, o, false);
    }
  }

  /** Extruded polygon in the local XY plane from z=0 to z=depth, front face inset by `bevel` (fraction). */
  plate(outline: V2[], depth: number, paint: Paint, o: PartOptions & { bevel?: number; face?: Paint } = {}): void {
    const pts = ccw(this.coarse ? trim(outline, 6) : outline);
    const mid = centroid(pts);
    const k = 1 - (o.bevel ?? 0);
    const face = o.face ?? paint;
    const inner = pts.map((p): V3 => [mid[0] + (p[0] - mid[0]) * k, mid[1] + (p[1] - mid[1]) * k, depth]);
    if (this.coarse) {
      for (let i = 1; i + 1 < inner.length; i++) this.tri(inner[0], inner[i], inner[i + 1], face, { ...o, vary: 0.3 }, false);
      // Thin plates sit flush on a surface; only thick ones need their edge.
      if (depth < 1) return;
    }
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const a: V3 = [pts[i][0], pts[i][1], 0];
      const b: V3 = [pts[j][0], pts[j][1], 0];
      this.tri(a, b, inner[j], paint, o, false);
      this.tri(a, inner[j], inner[i], paint, o, false);
      if (this.coarse) continue;
      this.tri([mid[0], mid[1], depth], inner[i], inner[j], face, { ...o, vary: 0.3 }, false);
      this.tri([mid[0], mid[1], 0], b, a, paint, o, false);
    }
  }

  /** Double-sided skin between two rails: wing membranes, capes, cloth. Rails must have equal lengths. */
  sheet(a: V3[], b: V3[], front: Paint, back: Paint = front, o: PartOptions = {}): void {
    for (let i = 0; i + 1 < a.length; i++) {
      for (const [p, q, r] of [[a[i], a[i + 1], b[i]], [a[i + 1], b[i + 1], b[i]]] as const) {
        this.tri(p, q, r, front, o, false);
        this.tri(p, r, q, back, o, false);
      }
    }
  }

  /** Bipyramid crystal along Y. */
  gem(at: V3, r: number, h: number, paint: Paint, o: PartOptions & { n?: number } = {}): void {
    const [x, y, z] = at;
    this.loft([
      { p: [x, y - h, z], r: [0, 0] },
      { p: [x, y - h * 0.25, z], r: [r, r] },
      { p: [x, y + h * 0.35, z], r: [r * 0.9, r * 0.9] },
      { p: [x, y + h, z], r: [0, 0] }
    ], paint, { rough: 0.08, ...o, n: o.n ?? 5, axis: 'y' });
  }

  tri(a: V3, b: V3, c: V3, paint: Paint, o: PartOptions = {}, invert = false): void {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-6) return;
    const s = (invert ? -1 : 1) / len;
    const hex = typeof paint === 'number' ? paint : paint({
      x: (a[0] + b[0] + c[0]) / 3, y: (a[1] + b[1] + c[1]) / 3, z: (a[2] + b[2] + c[2]) / 3,
      nx: nx * s, ny: ny * s, nz: nz * s
    });
    const swap = invert !== this.flip;
    for (const v of swap ? [a, c, b] : [a, b, c]) this.pos.push(...this.apply(v));
    const vary = o.vary ?? 1;
    tmpColor.setHex(hex, THREE.LinearSRGBColorSpace).getHSL(hsl, THREE.LinearSRGBColorSpace);
    tmpColor.setHSL(
      (hsl.h + (this.rng() - 0.5) * 0.022 * vary + 1) % 1, hsl.s,
      Math.min(1, hsl.l * (1 + (this.rng() - 0.5) * 0.12 * vary)), THREE.LinearSRGBColorSpace
    );
    this.col.push(tmpColor.r, tmpColor.g, tmpColor.b);
    this.mats.push(o.mat ?? MAT.solid);
    this.owner.push(this.current);
  }

  /**
   * Draws `chains` connected fissures by walking across neighbouring facets of the given bones.
   * They are near-invisible scars until the creature awakens.
   */
  cracks(bones: string[], chains: number, steps: number, width: number, mat: MatId = MAT.crack, hex?: number): void {
    const allowed = new Set(bones.map((b) => this.find(b)));
    const q = this.pos;
    const key = (i: number) => `${Math.round(q[i] * 20)},${Math.round(q[i + 1] * 20)},${Math.round(q[i + 2] * 20)}`;
    const edges = new Map<string, number[]>();
    const pool: number[] = [];
    const total = this.owner.length;
    const edgeKey = (t: number, e: number) => {
      const a = key(t * 9 + e * 3);
      const b = key(t * 9 + ((e + 1) % 3) * 3);
      return a < b ? a + b : b + a;
    };
    for (let t = 0; t < total; t++) {
      if (!allowed.has(this.owner[t]) || this.mats[t] !== MAT.solid) continue;
      pool.push(t);
      for (let e = 0; e < 3; e++) {
        const k = edgeKey(t, e);
        const list = edges.get(k);
        if (list) list.push(t * 3 + e);
        else edges.set(k, [t * 3 + e]);
      }
    }
    const bone = this.current;
    const middle = (t: number, e: number, bias: number): V3 => {
      const a = t * 9 + e * 3;
      const b = t * 9 + ((e + 1) % 3) * 3;
      return [q[a] + (q[b] - q[a]) * bias, q[a + 1] + (q[b + 1] - q[a + 1]) * bias, q[a + 2] + (q[b + 2] - q[a + 2]) * bias];
    };
    const saved = this.matrix;
    const flipped = this.flip;
    this.matrix = new THREE.Matrix4();
    this.flip = false;
    const wanted = this.coarse ? Math.ceil(chains * 0.4) : chains;
    for (let c = 0; c < wanted && pool.length > 0; c++) {
      let t = pool[Math.floor(this.rng() * pool.length)];
      let from = Math.floor(this.rng() * 3);
      let entry = middle(t, from, 0.5);
      const seen = new Set<number>();
      for (let i = 0; i < steps && !seen.has(t); i++) {
        seen.add(t);
        const to = (from + 1 + Math.floor(this.rng() * 2)) % 3;
        const next = (edges.get(edgeKey(t, to)) ?? []).find((x) => Math.floor(x / 3) !== t);
        const exit = middle(t, to, 0.5);
        const n = this.normalOf(t);
        const w0 = width * (i === 0 ? 0.15 : 1);
        const w1 = width * (i === steps - 1 || next === undefined ? 0.1 : 1);
        const d: V3 = [exit[0] - entry[0], exit[1] - entry[1], exit[2] - entry[2]];
        const len = Math.hypot(...d) || 1;
        const s: V3 = [(n[1] * d[2] - n[2] * d[1]) / len, (n[2] * d[0] - n[0] * d[2]) / len, (n[0] * d[1] - n[1] * d[0]) / len];
        const at = (p: V3, k: number): V3 => [
          p[0] + s[0] * k + n[0] * 0.12, p[1] + s[1] * k + n[1] * 0.12, p[2] + s[2] * k + n[2] * 0.12
        ];
        tmpColor.setRGB(this.col[t * 3], this.col[t * 3 + 1], this.col[t * 3 + 2], THREE.LinearSRGBColorSpace).multiplyScalar(0.8);
        const paint = hex ?? tmpColor.getHex(THREE.LinearSRGBColorSpace);
        this.current = this.owner[t];
        const o = { mat, vary: 0 };
        this.tri(at(entry, -w0), at(exit, -w1), at(exit, w1), paint, o);
        this.tri(at(entry, -w0), at(exit, w1), at(entry, w0), paint, o);
        if (next === undefined) break;
        entry = exit;
        from = next % 3;
        t = Math.floor(next / 3);
      }
    }
    this.matrix = saved;
    this.flip = flipped;
    this.current = bone;
  }

  /** `keepHidden` keeps facets buried inside other parts: needed when animation pulls the parts well apart. */
  finish(options: { keepHidden?: boolean } = {}): Rig {
    let shade = this.bakeOcclusion();
    if (!options.keepHidden) shade = this.dropBuried(shade);
    const count = this.owner.length;
    const position = new Float32Array(this.pos);
    const centre = new Float32Array(count * 9);
    const normal = new Int8Array(count * 12);
    const colour = new Uint8Array(count * 12);
    const tag = new Uint8Array(count * 6);
    const solid: number[] = [];
    let height = 0;
    for (let t = 0; t < count; t++) {
      const n = this.normalOf(t);
      const p = t * 9;
      for (let v = 0; v < 3; v++) {
        for (let k = 0; k < 3; k++) {
          centre[p + v * 3 + k] = (position[p + k] + position[p + 3 + k] + position[p + 6 + k]) / 3;
          normal[t * 12 + v * 4 + k] = Math.round(n[k] * 127);
          colour[t * 12 + v * 4 + k] = Math.round(this.col[t * 3 + k] * 255);
        }
        colour[t * 12 + v * 4 + 3] = Math.round(Math.max(0, shade[t]) * 255);
        tag[t * 6 + v * 2] = this.owner[t];
        tag[t * 6 + v * 2 + 1] = this.mats[t];
        if (!this.ghost.has(this.owner[t])) height = Math.max(height, position[p + v * 3 + 1]);
      }
      if (!this.ghost.has(this.owner[t]) && this.mats[t] !== MAT.eye) solid.push(t);
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aCentre', new THREE.BufferAttribute(centre, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colour, 4, true));
    geometry.setAttribute('aTag', new THREE.BufferAttribute(tag, 2));
    const samples = Math.min(36, solid.length);
    const debris = new Float32Array(samples * 6);
    for (let i = 0; i < samples; i++) {
      const t = solid[Math.floor((i / samples) * solid.length)];
      debris.set([centre[t * 9], centre[t * 9 + 1], centre[t * 9 + 2]], i * 6);
      debris.set([this.col[t * 3], this.col[t * 3 + 1], this.col[t * 3 + 2]], i * 6 + 3);
    }
    const names = new Map(this.bones.map((b, i) => [b.name, i]));
    return {
      bones: this.bones, geometry, triangles: count, debris, height,
      index: (name) => names.get(name) ?? -1
    };
  }

  /** Second opinion before dropping a facet: a dense fan of rays from near each corner. */
  private isBuried(
    q: Float32Array, t: number, nx: number, ny: number, nz: number, centre: Float32Array, radius: Float32Array,
    near: Int32Array, candidates: number
  ): boolean {
    for (let v = 0; v < 3; v++) {
      const ox = q[t * 9 + v * 3] * 0.8 + centre[t * 3] * 0.2 + nx * 0.03;
      const oy = q[t * 9 + v * 3 + 1] * 0.8 + centre[t * 3 + 1] * 0.2 + ny * 0.03;
      const oz = q[t * 9 + v * 3 + 2] * 0.8 + centre[t * 3 + 2] * 0.2 + nz * 0.03;
      for (let i = 0; i < PROBE_COUNT; i++) {
        const rx = PROBES[i * 3], ry = PROBES[i * 3 + 1], rz = PROBES[i * 3 + 2];
        if (rx * nx + ry * ny + rz * nz < 0.05) continue;
        let hit = false;
        for (let c = 0; c < candidates && !hit; c++) {
          const u = near[c];
          const dx = centre[u * 3] - ox, dy = centre[u * 3 + 1] - oy, dz = centre[u * 3 + 2] - oz;
          const along = dx * rx + dy * ry + dz * rz;
          if (dx * dx + dy * dy + dz * dz - along * along > radius[u] * radius[u]) continue;
          hit = rayHit(q, u * 9, ox, oy, oz, rx, ry, rz) > 0;
        }
        if (!hit) return false;
      }
    }
    return true;
  }

  /** Removes facets no occlusion ray could escape from. Roughly a tenth of a layered model is never visible. */
  private dropBuried(shade: Float32Array): Float32Array {
    let w = 0;
    for (let t = 0; t < this.owner.length; t++) {
      if (shade[t] < 0) continue;
      for (let k = 0; k < 9; k++) this.pos[w * 9 + k] = this.pos[t * 9 + k];
      for (let k = 0; k < 3; k++) this.col[w * 3 + k] = this.col[t * 3 + k];
      this.mats[w] = this.mats[t];
      this.owner[w] = this.owner[t];
      shade[w] = shade[t];
      w++;
    }
    this.pos.length = w * 9;
    this.col.length = w * 3;
    this.mats.length = this.owner.length = w;
    return shade.subarray(0, w);
  }

  private normalOf(t: number): [number, number, number] {
    const q = this.pos;
    const i = t * 9;
    const ax = q[i + 3] - q[i], ay = q[i + 4] - q[i + 1], az = q[i + 5] - q[i + 2];
    const bx = q[i + 6] - q[i], by = q[i + 7] - q[i + 1], bz = q[i + 8] - q[i + 2];
    const n: [number, number, number] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const len = Math.hypot(...n) || 1;
    return [n[0] / len, n[1] / len, n[2] / len];
  }

  /** Short-range ray occlusion per facet: gives the soft contact shading the reference paintings have. Buried = -1. */
  private bakeOcclusion(): Float32Array {
    const count = this.owner.length;
    const shade = new Float32Array(count).fill(1);
    // Only real facets take part. Flat typed arrays keep the inner loop tight: this runs for every model at boot.
    const solid: number[] = [];
    let top = 1;
    for (let t = 0; t < count; t++) {
      if (this.ghost.has(this.owner[t])) continue;
      solid.push(t);
      top = Math.max(top, this.pos[t * 9 + 1]);
    }
    const n = solid.length;
    const q = new Float32Array(n * 9);
    const centre = new Float32Array(n * 3);
    const radius = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 9; k++) q[i * 9 + k] = this.pos[solid[i] * 9 + k];
      for (let k = 0; k < 3; k++) centre[i * 3 + k] = (q[i * 9 + k] + q[i * 9 + 3 + k] + q[i * 9 + 6 + k]) / 3;
      for (let v = 0; v < 3; v++) {
        radius[i] = Math.max(radius[i], Math.hypot(
          q[i * 9 + v * 3] - centre[i * 3], q[i * 9 + v * 3 + 1] - centre[i * 3 + 1], q[i * 9 + v * 3 + 2] - centre[i * 3 + 2]
        ));
      }
    }
    const reach = top * 0.26;
    const near = new Int32Array(n);
    for (let t = 0; t < n; t++) {
      const [nx, ny, nz] = this.normalOf(solid[t]);
      const ox = centre[t * 3] + nx * 0.02, oy = centre[t * 3 + 1] + ny * 0.02, oz = centre[t * 3 + 2] + nz * 0.02;
      let candidates = 0;
      for (let u = 0; u < n; u++) {
        const dx = centre[u * 3] - ox, dy = centre[u * 3 + 1] - oy, dz = centre[u * 3 + 2] - oz;
        const far = reach + radius[u];
        if (u !== t && dx * dx + dy * dy + dz * dz < far * far && dx * nx + dy * ny + dz * nz > -radius[u]) near[candidates++] = u;
      }
      let blocked = 0;
      let total = 0;
      let open = 0;
      for (let i = 0; i < AO_COUNT; i++) {
        const rx = AO_RAYS[i * 3], ry = AO_RAYS[i * 3 + 1], rz = AO_RAYS[i * 3 + 2];
        const w = rx * nx + ry * ny + rz * nz;
        if (w < 0.15) continue;
        total += w;
        // The ground occludes too.
        if (ry < 0 && oy / -ry < reach) {
          blocked += w * 0.6;
          open++;
          continue;
        }
        let hit = false;
        for (let c = 0; c < candidates; c++) {
          const u = near[c];
          const dx = centre[u * 3] - ox, dy = centre[u * 3 + 1] - oy, dz = centre[u * 3 + 2] - oz;
          const along = dx * rx + dy * ry + dz * rz;
          if (dx * dx + dy * dy + dz * dz - along * along > radius[u] * radius[u]) continue;
          const dist = rayHit(q, u * 9, ox, oy, oz, rx, ry, rz);
          if (dist > 0 && dist < reach) {
            blocked += w * (1 - dist / reach);
            hit = true;
            break;
          }
        }
        if (!hit) open++;
      }
      shade[solid[t]] = open === 0 && this.isBuried(q, t, nx, ny, nz, centre, radius, near, candidates) ? -1 : 1 - (total > 0 ? blocked / total : 0);
    }
    return shade;
  }

  private ringFrame(rings: Ring[], i: number, axis: 'x' | 'y' | 'path'): [V3, V3] {
    if (axis === 'x') return [[0, 1, 0], [0, 0, 1]];
    if (axis === 'y') return [[1, 0, 0], [0, 0, 1]];
    const a = rings[Math.max(0, i - 1)].p;
    const b = rings[Math.min(rings.length - 1, i + 1)].p;
    const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const v = Math.abs(t.z) > 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    v.addScaledVector(t, -v.dot(t)).normalize();
    const u = v.clone().cross(t);
    return [[u.x, u.y, u.z], [v.x, v.y, v.z]];
  }

  private apply(v: V3): V3 {
    const e = this.matrix.elements;
    return [
      e[0] * v[0] + e[4] * v[1] + e[8] * v[2] + e[12],
      e[1] * v[0] + e[5] * v[1] + e[9] * v[2] + e[13],
      e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14]
    ];
  }

  private find(name: string): number {
    const i = this.bones.findIndex((b) => b.name === name);
    if (i < 0) throw new Error(`Unknown bone ${name}`);
    return i;
  }
}

const coarseSides = (n: number) => (n >= 9 ? 6 : n >= 7 ? 5 : n >= 5 ? 4 : 3);

/** Drops the rings that matter least to the silhouette, keeping both ends. */
function thin(shape: Ring[]): Ring[] {
  const rings = [...shape];
  const widest = Math.max(...rings.map((r) => Math.max(r.r[0], r.r[1])));
  while (rings.length > 3) {
    let best = -1;
    let least = widest * 0.42;
    for (let i = 1; i + 1 < rings.length; i++) {
      const a = rings[i - 1], b = rings[i], c = rings[i + 1];
      const la = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
      const lc = Math.hypot(b.p[0] - c.p[0], b.p[1] - c.p[1], b.p[2] - c.p[2]);
      const t = la / (la + lc || 1);
      const off = (x: number, y: number, z: number) => y - (x + (z - x) * t);
      const loss = Math.hypot(off(a.p[0], b.p[0], c.p[0]), off(a.p[1], b.p[1], c.p[1]), off(a.p[2], b.p[2], c.p[2]))
        + Math.max(Math.abs(off(a.r[0], b.r[0], c.r[0])), Math.abs(off(a.r[1], b.r[1], c.r[1])));
      if (loss < least) {
        least = loss;
        best = i;
      }
    }
    if (best < 0) break;
    rings.splice(best, 1);
  }
  return rings;
}

/** Reduces an outline to `most` points by cutting its flattest corners. */
function trim(outline: V2[], most: number): V2[] {
  const pts = [...outline];
  while (pts.length > most) {
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
      if (area < least) {
        least = area;
        best = i;
      }
    }
    pts.splice(best, 1);
  }
  return pts;
}

function centroid(pts: V2[]): V2 {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

function ccw(pts: V2[]): V2[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area < 0 ? [...pts].reverse() : pts;
}

/** Evenly spread directions on a sphere, xyz triples. */
const sphereRays = (count: number) => Float32Array.from({ length: count * 3 }, (_, i) => {
  const ray = Math.floor(i / 3);
  const y = 1 - ((ray + 0.5) / count) * 2;
  const r = Math.sqrt(1 - y * y);
  return i % 3 === 0 ? Math.cos(ray * 2.399963) * r : i % 3 === 1 ? y : Math.sin(ray * 2.399963) * r;
});
const AO_COUNT = 26;
const AO_RAYS = sphereRays(AO_COUNT);
const PROBE_COUNT = 90;
const PROBES = sphereRays(PROBE_COUNT);

/** Moller-Trumbore, both sides. Returns distance or -1. */
function rayHit(q: Float32Array, i: number, ox: number, oy: number, oz: number, rx: number, ry: number, rz: number): number {
  const e1x = q[i + 3] - q[i], e1y = q[i + 4] - q[i + 1], e1z = q[i + 5] - q[i + 2];
  const e2x = q[i + 6] - q[i], e2y = q[i + 7] - q[i + 1], e2z = q[i + 8] - q[i + 2];
  const px = ry * e2z - rz * e2y, py = rz * e2x - rx * e2z, pz = rx * e2y - ry * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-9) return -1;
  const inv = 1 / det;
  const tx = ox - q[i], ty = oy - q[i + 1], tz = oz - q[i + 2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (rx * qx + ry * qy + rz * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}
