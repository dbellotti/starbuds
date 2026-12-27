/** Shape reduction for the light models: fewer sides, rings and outline points. */
import type { Ring, V2 } from './kit';

/** Side count for a low-detail loft. */
export const coarseSides = (n: number, radius: number) => (radius < 1.9 ? 3 : n >= 9 ? 6 : n >= 7 ? 5 : n >= 5 ? 4 : 3);

/** Drops the rings that matter least to the silhouette, keeping both ends. */
export function thin(shape: Ring[]): Ring[] {
  const rings = [...shape];
  const widest = Math.max(...rings.map((r) => Math.max(r.r[0], r.r[1])));
  while (rings.length > 3) {
    let best = -1;
    let least = widest * 0.5;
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
export function trim(outline: V2[], most: number): V2[] {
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
