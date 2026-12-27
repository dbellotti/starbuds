import * as THREE from 'three';

import { KEY_DIRECTION, rgb, type Palette, type Rgb } from './palette';

export type Paint = number | readonly number[];
export type V3 = readonly [number, number, number];

const POLE = 1.618;
const ICO_POINTS: V3[] = ([
  [-1, POLE, 0], [1, POLE, 0], [-1, -POLE, 0], [1, -POLE, 0], [0, -1, POLE], [0, 1, POLE], [0, -1, -POLE], [0, 1, -POLE],
  [POLE, 0, -1], [POLE, 0, 1], [-POLE, 0, -1], [-POLE, 0, 1]
] as V3[]).map(([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
});
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
];

/** Floats kept per triangle: 9 position, 3 normal, 3 colour, 4 aux, 1 casts-shadow. */
const STRIDE = 20;

/**
 * Flat-shaded triangle soup. Everything solid in the world is authored through this, then either baked into chunk
 * meshes (light multiplied into the vertex colours) or exported with normals for instancing.
 */
export class Facets {
  data = new Float32Array(STRIDE * 1024);
  count = 0;
  /** Painter state, applied to the triangles that follow. */
  sway = 0;
  glow = 0;
  shimmer = 0;
  cast = true;
  vary = 1;
  private m: number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  private seed: number;

  constructor(seed = 1) {
    this.seed = seed >>> 0 || 1;
  }

  rnd(): number {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }

  /** Runs `draw` in a nested space: translate, yaw, uniform scale, then lean (shear along height). */
  at(x: number, y: number, z: number, yaw: number, scale: number, draw: () => void, leanX = 0, leanZ = 0): void {
    const c = Math.cos(yaw) * scale;
    const s = Math.sin(yaw) * scale;
    this.push([c, leanX * scale, -s, x, 0, scale, 0, y, s, leanZ * scale, c, z], draw);
  }

  /** Tilts what `draw` makes: `pitch` about local z, `roll` about local x, around the current origin. */
  tilt(pitch: number, roll: number, draw: () => void): void {
    const [cp, sp, cr, sr] = [Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    this.push([cp, -sp * cr, sp * sr, 0, sp, cp * cr, -cp * sr, 0, 0, sr, cr, 0], draw);
  }

  private push(b: number[], draw: () => void): void {
    const a = this.m;
    const o = new Array<number>(12);
    for (let r = 0; r < 3; r += 1) {
      for (let k = 0; k < 4; k += 1) {
        o[r * 4 + k] = a[r * 4] * b[k] + a[r * 4 + 1] * b[4 + k] + a[r * 4 + 2] * b[8 + k] + (k === 3 ? a[r * 4 + 3] : 0);
      }
    }
    this.m = o;
    draw();
    this.m = a;
  }

  /** `away`: a point (local space) the face should look away from. Without it, counter-clockwise is the front. */
  tri(a: V3, b: V3, c: V3, paint: Paint, away?: V3): void {
    if ((this.count + 1) * STRIDE > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    const d = this.data;
    const o = this.count * STRIDE;
    const m = this.m;
    const put = (at: number, v: V3): void => {
      d[at] = m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3];
      d[at + 1] = m[4] * v[0] + m[5] * v[1] + m[6] * v[2] + m[7];
      d[at + 2] = m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11];
    };
    put(o, a);
    put(o + 3, b);
    put(o + 6, c);
    const ux = d[o + 3] - d[o], uy = d[o + 4] - d[o + 1], uz = d[o + 5] - d[o + 2];
    const vx = d[o + 6] - d[o], vy = d[o + 7] - d[o + 1], vz = d[o + 8] - d[o + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-7) return;
    if (away) {
      put(o + 9, away);
      const out = nx * (d[o] + d[o + 3] + d[o + 6] - 3 * d[o + 9]) + ny * (d[o + 1] + d[o + 4] + d[o + 7] - 3 * d[o + 10])
        + nz * (d[o + 2] + d[o + 5] + d[o + 8] - 3 * d[o + 11]);
      if (out < 0) {
        for (let k = 0; k < 3; k += 1) [d[o + 3 + k], d[o + 6 + k]] = [d[o + 6 + k], d[o + 3 + k]];
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
    }
    d[o + 9] = nx / len;
    d[o + 10] = ny / len;
    d[o + 11] = nz / len;
    const base = rgb(typeof paint === 'number' ? paint : paint[Math.floor(this.rnd() * paint.length)]);
    const value = 1 + (this.rnd() - 0.5) * 0.2 * this.vary;
    const warm = (this.rnd() - 0.5) * 0.07 * this.vary;
    d[o + 12] = base[0] * value * (1 + warm);
    d[o + 13] = base[1] * value;
    d[o + 14] = base[2] * value * (1 - warm);
    d[o + 15] = this.sway;
    d[o + 16] = this.glow;
    d[o + 17] = this.shimmer;
    d[o + 18] = this.rnd();
    d[o + 19] = this.cast ? 1 : 0;
    this.count += 1;
  }

  quad(a: V3, b: V3, c: V3, d: V3, paint: Paint, away?: V3): void {
    if (this.rnd() < 0.5) {
      this.tri(a, b, c, paint, away);
      this.tri(a, c, d, paint, away);
    } else {
      this.tri(b, c, d, paint, away);
      this.tri(b, d, a, paint, away);
    }
  }

  /** Box standing on (x, y, z). `taper` scales the top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, paint: Paint, taper = 1, top: Paint = paint): void {
    const [a, b] = [w / 2, d / 2];
    const mid: V3 = [x, y + h / 2, z];
    const lo: V3[] = [[x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b]];
    const hi = lo.map((p): V3 => [x + (p[0] - x) * taper, y + h, z + (p[2] - z) * taper]);
    for (let i = 0; i < 4; i += 1) this.quad(lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i], paint, mid);
    this.quad(hi[0], hi[1], hi[2], hi[3], top, mid);
  }

  /** Square-section bar between two points. */
  bar(p: V3, q: V3, thick: number, paint: Paint, thickEnd = thick): void {
    const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const up: V3 = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = unit(cross(d, up));
    const v = unit(cross(d, u));
    const mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    const ring = (o: V3, t: number): V3[] => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [
      o[0] + (u[0] * i + v[0] * j) * t / 2, o[1] + (u[1] * i + v[1] * j) * t / 2, o[2] + (u[2] * i + v[2] * j) * t / 2
    ] as const);
    const a = ring(p, thick);
    const b = ring(q, thickEnd);
    for (let i = 0; i < 4; i += 1) this.quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i], paint, mid);
    this.quad(a[0], a[1], a[2], a[3], paint, mid);
    this.quad(b[0], b[1], b[2], b[3], paint, mid);
  }

  /** Upright n-gon solid of stacked rings [height, radius]. A zero radius makes a point. */
  lathe(x: number, z: number, n: number, rings: ReadonlyArray<readonly [number, number]>, paint: Paint | Paint[], rough = 0, cap = true): void {
    const spin = this.rnd() * 6.28;
    const pts = rings.map(([y, r]) => Array.from({ length: n }, (_, k): V3 => {
      const a = spin + (k / n) * Math.PI * 2;
      const rr = r * (1 + (this.rnd() - 0.5) * 2 * rough);
      return [x + Math.cos(a) * rr, y + (this.rnd() - 0.5) * rough * r, z + Math.sin(a) * rr];
    }));
    for (let i = 0; i + 1 < rings.length; i += 1) {
      const p = Array.isArray(paint) && typeof paint[0] !== 'number' ? (paint)[Math.min(i, paint.length - 1)] : (paint as Paint);
      const [y0, r0] = rings[i];
      const [y1, r1] = rings[i + 1];
      // Rings that spread sideways (roofs, caps) need a reference below or above the band, not inside it.
      const flat = Math.abs(r1 - r0) > Math.abs(y1 - y0) * 1.5;
      const away: V3 = [x, flat ? Math.min(y0, y1) - (r1 < r0 ? 1 : -1) * 1000 : (y0 + y1) / 2, z];
      for (let k = 0; k < n; k += 1) {
        const k2 = (k + 1) % n;
        if (r1 === 0) this.tri(pts[i][k], pts[i][k2], [x, y1, z], p, away);
        else if (r0 === 0) this.tri(pts[i + 1][k], pts[i + 1][k2], [x, y0, z], p, away);
        else this.quad(pts[i][k], pts[i][k2], pts[i + 1][k2], pts[i + 1][k], p, away);
      }
    }
    const last = rings.length - 1;
    if (cap && rings[last][1] > 0) {
      const p = Array.isArray(paint) && typeof paint[0] !== 'number' ? (paint)[paint.length - 1] : (paint as Paint);
      for (let k = 0; k < n; k += 1) this.tri(pts[last][k], pts[last][(k + 1) % n], [x, rings[last][0], z], p, [x, -1e4, z]);
    }
  }

  /** Twenty-facet lump: foliage, rocks, orbs. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Paint, rough = 0.14, detail = 0): void {
    const mid: V3 = [x, y, z];
    const wob = ICO_POINTS.map(() => 1 + (this.rnd() - 0.5) * 2 * rough);
    const spin = rough > 0 ? this.rnd() * 6.28 : 0.3;
    const [c, s] = [Math.cos(spin), Math.sin(spin)];
    const place = (p: V3, w: number): V3 => {
      const px = p[0] * c - p[2] * s;
      const pz = p[0] * s + p[2] * c;
      return [x + px * rx * w, y + p[1] * ry * w, z + pz * rz * w];
    };
    for (const f of ICO_FACES) {
      const [a, b, d] = f.map((i) => ICO_POINTS[i]);
      const [pa, pb, pd] = f.map((i) => place(ICO_POINTS[i], wob[i]));
      if (detail === 0) {
        this.tri(pa, pb, pd, paint, mid);
        continue;
      }
      const half = (p: V3, q: V3): V3 => place(unit([p[0] + q[0], p[1] + q[1], p[2] + q[2]]), 1);
      const [ab, bd, da] = [half(a, b), half(b, d), half(d, a)];
      this.tri(pa, ab, da, paint, mid);
      this.tri(pb, bd, ab, paint, mid);
      this.tri(pd, da, bd, paint, mid);
      this.tri(ab, bd, da, paint, mid);
    }
  }

  /** Crystal: leaning hexagonal prism with an off-centre tip, standing on (x, y, z). */
  crystal(x: number, y: number, z: number, r: number, h: number, leanX: number, leanZ: number, paint: Paint, n = 5): void {
    const spin = this.rnd() * 6.28;
    const mid: V3 = [x + leanX * 0.4, y + h * 0.4, z + leanZ * 0.4];
    const ring = (t: number, rr: number): V3[] => Array.from({ length: n }, (_, k): V3 => {
      const a = spin + (k / n) * Math.PI * 2;
      return [x + leanX * t + Math.cos(a) * rr, y + h * t, z + leanZ * t + Math.sin(a) * rr];
    });
    const a = ring(0, r * 0.72);
    const b = ring(0.66, r);
    const tip: V3 = [x + leanX * 1.05, y + h, z + leanZ * 1.05];
    for (let k = 0; k < n; k += 1) {
      const k2 = (k + 1) % n;
      this.quad(a[k], a[k2], b[k2], b[k], paint, mid);
      this.tri(b[k], b[k2], tip, paint, mid);
    }
  }

  /** Pitched roof with gable ends; the ridge runs along local x. */
  gable(x: number, y: number, z: number, w: number, h: number, d: number, roof: Paint, end: Paint): void {
    const [a, b] = [w / 2, d / 2];
    const mid: V3 = [x, y - 5, z];
    const r0: V3 = [x - a, y + h, z];
    const r1: V3 = [x + a, y + h, z];
    for (const s of [-1, 1]) {
      this.quad([x - a, y, z + b * s], [x + a, y, z + b * s], r1, r0, roof, mid);
      this.tri([x + a * s, y, z - b], [x + a * s, y, z + b], [x + a * s, y + h, z], end, mid);
    }
  }

  /** Thin two-sided leaf from a base point: crops, grass, reeds. Only the tip sways. */
  blade(x: number, z: number, h: number, w: number, leanX: number, leanZ: number, paint: Paint): void {
    const a = this.rnd() * Math.PI;
    const dx = Math.cos(a) * w * 0.5;
    const dz = Math.sin(a) * w * 0.5;
    // Always faces the camera side, so it can be single-sided like everything else.
    this.tri([x - dx, 0, z - dz], [x + dx, 0, z + dz], [x + leanX, h, z + leanZ], paint, [x, -60, z - 100]);
  }

  /** Bakes light into 8-bit vertex colours. */
  bake(p: Palette, skipFloorShade = false): THREE.BufferGeometry {
    const n = this.count;
    const position = new Float32Array(n * 9);
    const color = new Uint8Array(n * 12);
    const aux = new Uint8Array(n * 12);
    const d = this.data;
    const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let t = 0; t < n; t += 1) {
      const o = t * STRIDE;
      const glow = d[o + 16];
      const up = d[o + 10] * 0.5 + 0.5;
      const key = Math.max(0, d[o + 9] * KEY_DIRECTION[0] + d[o + 10] * KEY_DIRECTION[1] + d[o + 11] * KEY_DIRECTION[2]);
      for (let v = 0; v < 3; v += 1) {
        for (let k = 0; k < 3; k += 1) position[t * 9 + v * 3 + k] = d[o + v * 3 + k];
        // Contact shade: things sit in the ground rather than on it.
        const y = d[o + v * 3 + 1];
        const floor = skipFloorShade || d[o + 19] === 0 ? 1 : 0.68 + 0.32 * Math.min(1, Math.max(0, y) / 16);
        const c = t * 12 + v * 4;
        for (let k = 0; k < 3; k += 1) {
          const light = (p.bounce[k] + (p.sky[k] - p.bounce[k]) * up + p.key[k] * key) * floor;
          color[c + k] = byte(d[o + 12 + k] * (light + (1 - light) * glow));
          aux[c + k] = byte(d[o + 15 + k]);
        }
        color[c + 3] = 255;
        aux[c + 3] = byte(d[o + 18]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 4, true));
    g.setAttribute('aAux', new THREE.BufferAttribute(aux, 4, true));
    g.computeBoundingSphere();
    return g;
  }

  /** Real silhouettes for free: every lit, shadow-casting facet squashed along the light onto the ground. */
  bakeShadow(): THREE.BufferGeometry | null {
    const d = this.data;
    const kx = -KEY_DIRECTION[0] / KEY_DIRECTION[1];
    const kz = -KEY_DIRECTION[2] / KEY_DIRECTION[1];
    const out: number[] = [];
    for (let t = 0; t < this.count; t += 1) {
      const o = t * STRIDE;
      if (d[o + 19] === 0) continue;
      if (d[o + 9] * KEY_DIRECTION[0] + d[o + 10] * KEY_DIRECTION[1] + d[o + 11] * KEY_DIRECTION[2] <= 0.02) continue;
      for (let v = 0; v < 3; v += 1) {
        const y = Math.max(0, d[o + v * 3 + 1]);
        out.push(d[o + v * 3] + y * kx, 0.4, d[o + v * 3 + 2] + y * kz);
      }
    }
    if (out.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
    g.computeBoundingSphere();
    return g;
  }

  /** Unlit colours plus normals, for instanced things that turn. */
  shape(): THREE.BufferGeometry {
    const n = this.count;
    const d = this.data;
    const position = new Float32Array(n * 9);
    const normal = new Int8Array(n * 12);
    const color = new Uint8Array(n * 12);
    for (let t = 0; t < n; t += 1) {
      const o = t * STRIDE;
      for (let v = 0; v < 3; v += 1) {
        for (let k = 0; k < 3; k += 1) {
          position[t * 9 + v * 3 + k] = d[o + v * 3 + k];
          normal[t * 12 + v * 4 + k] = Math.round(d[o + 9 + k] * 127);
          color[t * 12 + v * 4 + k] = Math.max(0, Math.min(255, Math.round(d[o + 12 + k] * 255)));
        }
        color[t * 12 + v * 4 + 3] = Math.round(d[o + 16] * 255);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 4, true));
    return g;
  }
}

export function lightScale(p: Palette): Rgb {
  return [p.sky[0] + p.key[0] * KEY_DIRECTION[1], p.sky[1] + p.key[1] * KEY_DIRECTION[1], p.sky[2] + p.key[2] * KEY_DIRECTION[1]];
}

function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
