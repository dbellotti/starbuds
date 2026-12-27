import { MAT, type Facet, type MatId, type Paint, type Sculpt, type V2, type V3 } from './kit';

/** Colours shared across the cast. */
export const INK = 0x1c1420;
export const LEATHER = 0x8a4c24;
export const LEATHER_DARK = 0x5c3422;
export const BRONZE = 0xb8763a;
export const BRONZE_LIGHT = 0xd59a52;
export const CREAM = 0xeadcb6;
export const STEEL = 0x9a968c;
export const HOSTILE = 0xff3d8b;

/** Paint helper: first matching rule wins. */
export function rules(base: number, ...list: Array<[(f: Facet) => boolean, number]>): Paint {
  return (f) => {
    for (const [test, hex] of list) if (test(f)) return hex;
    return base;
  };
}

export interface EyeOptions {
  at: V3;
  /** Direction the eye looks: yaw towards the side, pitch up. */
  yaw: number;
  pitch?: number;
  size: V2;
  white: number;
  pupil: number;
  whiteMat?: MatId;
  pupilMat?: MatId;
  /** Slope of the upper lid: 0 = neutral, 1 = furious. */
  scowl?: number;
  /** Pupil size relative to the eye. */
  gaze?: V2;
  /** Pupil centre offset: negative x looks inward. */
  look?: V2;
  brow?: number;
  glint?: boolean;
  round?: boolean;
}

/** A plate eye with a slanted lid, set on the surface of a head. Author for the right side. */
export function eye(s: Sculpt, o: EyeOptions): void {
  const [w, h] = o.size;
  const k = o.scowl ?? 0.6;
  // Local plate space: x = towards the nose, y = up, z = out of the head.
  s.place({ at: o.at, rot: [0, Math.PI / 2 - o.yaw, 0] }, () => s.place({ rot: [-(o.pitch ?? 0), 0, 0] }, () => {
    const outer = h * 0.75;
    const inner = h * (0.75 - k * 0.95);
    const white: V2[] = o.round
      ? [[w, 0], [w * 0.7, inner], [-w * 0.55, outer * 1.1], [-w, h * 0.35], [-w, -h * 0.45], [-w * 0.45, -h], [w * 0.45, -h], [w * 0.95, -h * 0.5]]
      : [[w, inner], [-w, outer], [-w, -h * 0.4], [-w * 0.35, -h], [w * 0.5, -h], [w, -h * 0.35]];
    s.plate(white, 0.5, o.white, { mat: o.whiteMat ?? MAT.solid, vary: 0.3 });
    const g = o.gaze ?? [0.5, 0.75];
    const look = o.look ?? [0.25, -0.1];
    const px = look[0] * w;
    const py = look[1] * h;
    const pw = g[0] * w;
    const ph = g[1] * h;
    const lid = (x: number) => outer + ((inner - outer) * (x + w)) / (2 * w) - 0.05;
    s.place({ at: [0, 0, 0.45] }, () => s.plate([
      [px + pw, Math.min(py + ph * 0.6, lid(px + pw))], [px, Math.min(py + ph, lid(px))],
      [px - pw, Math.min(py + ph * 0.6, lid(px - pw))], [px - pw, py - ph * 0.6], [px, py - ph], [px + pw, py - ph * 0.6]
    ], 0.35, o.pupil, { mat: o.pupilMat ?? MAT.solid, vary: 0 }));
    if (o.glint && !s.coarse) {
      s.place({ at: [px - pw * 0.1, py + ph * 0.15, 0.75] }, () => {
        const q = Math.min(w, h) * 0.2;
        s.plate([[-q, -q], [q, -q], [q, q], [-q, q]], 0.15, 0xffffff, { mat: MAT.glow, vary: 0 });
      });
    }
    if (o.brow !== undefined) {
      const t = h * 0.42;
      s.plate([[w * 1.25, inner - 0.15], [w * 1.15, inner + t], [-w * 1.15, outer + t * 1.1], [-w * 1.3, outer - 0.1]], 1.5, o.brow, { bevel: 0.15 });
    }
  }));
}

/** Jagged collar of pointed tabs hanging from an ellipse. */
export function fringe(
  s: Sculpt, at: V3, top: V2, tip: V2, drop: number, n: number, paint: Paint, spin = 0
): void {
  if (s.coarse) n = Math.max(5, Math.round(n * 0.7));
  for (let i = 0; i < n; i++) {
    const a0 = ((i + spin) / n) * Math.PI * 2;
    const a1 = ((i + 1 + spin) / n) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const d = drop * (0.8 + s.rng() * 0.45);
    const p = (a: number, r: V2, y: number): V3 => [at[0] + Math.cos(a) * r[0], at[1] + y, at[2] + Math.sin(a) * r[1]];
    const a = p(a0, top, 0);
    const b = p(a1, top, 0);
    const c = p(am, tip, -d);
    const m = p(am, [top[0] * 1.04 + 0.4, top[1] * 1.04 + 0.4], -d * 0.25);
    for (const [q, r] of [[a, c], [c, b], [b, a]] as const) s.tri(m, r, q, paint);
    if (s.coarse) continue;
    s.tri(a, b, c, paint);
  }
}

/** A strap that hugs an ellipsoid along a tilted great circle. */
export function strap(
  s: Sculpt, at: V3, radii: V3, rot: V3, height: number, paint: Paint, offset = 0, n = 11
): void {
  s.place({ at, scale: radii }, () => s.place({ rot }, () => {
    const r = Math.sqrt(Math.max(0.05, 1 - offset * offset)) * 1.06;
    s.band([0, offset, 0], [r, r], height, 0.12, paint, { n });
  }));
}

/** Pointed feather in the local XY plane, growing along +X. */
export function feather(s: Sculpt, length: number, width: number, thick: number, paint: Paint): void {
  s.leaf([
    [0, -width * 0.35], [length * 0.55, -width * 0.5], [length * 0.9, -width * 0.28], [length, width * 0.1],
    [length * 0.8, width * 0.45], [length * 0.35, width * 0.5], [0, width * 0.35]
  ], thick, paint, { mid: [length * 0.5, 0] });
}

/** Three-toed bird foot at the origin, toes along +X. */
export function claw(s: Sculpt, size: number, paint: Paint): void {
  for (const a of [-0.55, 0, 0.55]) {
    s.loft([
      { p: [0, size * 0.28, 0], r: [size * 0.26, size * 0.24] },
      { p: [Math.cos(a) * size * 0.75, size * 0.16, Math.sin(a) * size * 0.75], r: [size * 0.16, size * 0.18] },
      { p: [Math.cos(a) * size * 1.35, 0.05, Math.sin(a) * size * 1.35], r: [0, 0] }
    ], paint, { n: 4, spin: 0.5, capStart: false });
  }
  s.loft([
    { p: [0, size * 0.25, 0], r: [size * 0.2, size * 0.2] }, { p: [-size * 0.7, 0.1, 0], r: [0, 0] }
  ], paint, { n: 4, spin: 0.5, capStart: false });
}

/** Tapered limb through points with matching radii. */
export function limb(s: Sculpt, points: V3[], radii: number[], paint: Paint, n = 5): void {
  s.loft(points.map((p, i) => ({ p, r: [radii[i], radii[i]] as const })), paint, { n, spin: 0.5 });
}

/** Ghost bones every enemy carries: floating shards when awakened, a crown when elite. */
export function menace(s: Sculpt, parent: string, at: V3, radius: number, size: number): void {
  s.bone('shards', 'root', [0, at[1] * 0.75, 0], { ghost: true });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    if (s.coarse && i === 3) break;
    s.gem([Math.cos(a) * radius, at[1] * (0.62 + (i % 2) * 0.3), Math.sin(a) * radius], size * 0.42, size * (0.9 + (i % 3) * 0.2), HOSTILE, { mat: MAT.glow, n: 4 });
  }
  s.bone('crown', parent, at, { ghost: true });
  // Elites always use the full model.
  if (s.coarse) return;
  const r = size * 1.7;
  s.band([at[0], at[1], at[2]], [r, r], size * 0.5, size * 0.3, BRONZE, { n: 8 });
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    s.gem([at[0] + Math.cos(a) * r, at[1] + size * 0.85, at[2] + Math.sin(a) * r], size * 0.42, size * (i % 2 ? 1 : 1.5), HOSTILE, { mat: MAT.glow, n: 4 });
  }
}
