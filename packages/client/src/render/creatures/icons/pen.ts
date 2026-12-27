/** Faceted 2D drawing: polygons are split into facets and each facet is lit from the upper left, like the models. */

export type P = readonly [number, number];

const LIGHT: P = [-0.45, -0.89];
const INK: readonly [number, number, number] = [30, 16, 38];
const WARM: readonly [number, number, number] = [255, 244, 214];

export function shade(hex: number, k: number): string {
  const target = k < 0 ? INK : WARM;
  const t = Math.min(1, Math.abs(k));
  const mix = (v: number, to: number) => Math.round(v + (to - v) * t);
  return `rgb(${mix((hex >> 16) & 255, target[0])},${mix((hex >> 8) & 255, target[1])},${mix(hex & 255, target[2])})`;
}

/** Draws in a -50..50 square, y down. */
export class Pen {
  private seed: number;

  constructor(readonly ctx: CanvasRenderingContext2D, seed: number) {
    this.seed = seed || 1;
  }

  random(): number {
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  at(x: number, y: number, scale: number, turn: number, draw: () => void): void {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.scale(scale, scale);
    draw();
    c.restore();
  }

  flip(draw: () => void): void {
    this.ctx.save();
    this.ctx.scale(-1, 1);
    draw();
    this.ctx.restore();
  }

  fill(pts: readonly P[], style: string): void {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = c.strokeStyle = style;
    // A hairline in the same colour hides the seams between facets.
    c.lineWidth = 0.6;
    c.lineJoin = 'round';
    c.stroke();
    c.fill();
  }

  /** Fan of facets around a raised point. */
  gem(pts: readonly P[], hex: number, mid?: P, contrast = 0.36): void {
    const m = mid ?? centre(pts);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = (a[0] + b[0]) / 2 - m[0];
      const dy = (a[1] + b[1]) / 2 - m[1];
      const len = Math.hypot(dx, dy) || 1;
      const lit = (dx * LIGHT[0] + dy * LIGHT[1]) / len;
      this.fill([m, a, b], shade(hex, lit * contrast + (this.random() - 0.5) * 0.1));
    }
  }

  /** Bevelled plate: lit rim, flat face. */
  slab(pts: readonly P[], hex: number, inset: number, face = hex): void {
    const m = centre(pts);
    const inner = pts.map((p): P => {
      const d = Math.hypot(p[0] - m[0], p[1] - m[1]) || 1;
      const k = Math.max(0, 1 - inset / d);
      return [m[0] + (p[0] - m[0]) * k, m[1] + (p[1] - m[1]) * k];
    });
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const dx = (pts[i][0] + pts[j][0]) / 2 - m[0];
      const dy = (pts[i][1] + pts[j][1]) / 2 - m[1];
      const len = Math.hypot(dx, dy) || 1;
      this.fill([pts[i], pts[j], inner[j], inner[i]], shade(hex, ((dx * LIGHT[0] + dy * LIGHT[1]) / len) * 0.42));
    }
    this.gem(inner, face, undefined, 0.12);
  }

  /** Two-tone ribbon along a path. `width` is the half width, constant or a function of 0..1. */
  tube(pts: readonly P[], width: number | ((t: number) => number), hex: number): void {
    const w = typeof width === 'number' ? () => width : width;
    const n = pts.length - 1;
    const side = pts.map((p, i): P => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      return [(-dy / len) * w(i / n), (dx / len) * w(i / n)];
    });
    for (let i = 0; i < n; i++) {
      for (const s of [1, -1]) {
        const lit = (side[i][0] * LIGHT[0] + side[i][1] * LIGHT[1]) * s / (Math.hypot(...side[i]) || 1);
        this.fill([
          pts[i], pts[i + 1], [pts[i + 1][0] + side[i + 1][0] * s, pts[i + 1][1] + side[i + 1][1] * s],
          [pts[i][0] + side[i][0] * s, pts[i][1] + side[i][1] * s]
        ], shade(hex, lit * 0.32 + (this.random() - 0.5) * 0.1));
      }
    }
  }

  /** Arc ribbon, tapering at both ends unless closed. Angles in turns. */
  arc(r: number, w: number, hex: number, from = 0, to = 1, squash = 1): void {
    const closed = to - from >= 0.999;
    const n = Math.max(5, Math.round((to - from) * 14));
    const pts = Array.from({ length: n + 1 }, (_, i): P => {
      const a = (from + ((to - from) * i) / n) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r * squash];
    });
    this.tube(pts, closed ? w : (t) => w * Math.min(1, Math.sin(t * Math.PI) * 1.9 + 0.08), hex);
  }

  /** Low-poly ball. */
  orb(x: number, y: number, r: number, hex: number, ry = r): void {
    const rows: Array<readonly [number, number, number]> = [[0, 1, 0], [0.5, 6, 0.2], [1, 9, 0]];
    const pts = rows.map(([k, n, spin]) => Array.from({ length: n }, (_, i): P => {
      const a = ((i + spin) / n) * Math.PI * 2 - 1;
      return [x + Math.cos(a) * r * k - (1 - k) * r * 0.16, y + Math.sin(a) * ry * k - (1 - k) * ry * 0.2];
    }));
    const paint = (a: P, b: P, c: P) => {
      const cx = ((a[0] + b[0] + c[0]) / 3 - x) / r;
      const cy = ((a[1] + b[1] + c[1]) / 3 - y) / ry;
      this.fill([a, b, c], shade(hex, (cx * LIGHT[0] + cy * LIGHT[1]) * 0.55 + 0.1 * (1 - Math.hypot(cx, cy)) + (this.random() - 0.5) * 0.12));
    };
    const [m] = pts[0];
    const inner = pts[1];
    const outer = pts[2];
    this.fill(outer, shade(hex, -0.1));
    inner.forEach((p, i) => paint(m, p, inner[(i + 1) % inner.length]));
    outer.forEach((p, i) => {
      const q = outer[(i + 1) % outer.length];
      const near = nearest(inner, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
      paint(p, q, near);
      paint(q, near, nearest(inner, q));
    });
  }

  /** Square motes and slivers thrown around the glyph. */
  sparks(hex: number, count = 7, from = 33, to = 45): void {
    for (let i = 0; i < count; i++) {
      const a = ((i + this.random() * 0.7) / count) * Math.PI * 2;
      const r = from + (to - from) * this.random();
      const s = 1.6 + this.random() * 2;
      this.at(Math.cos(a) * r, Math.sin(a) * r, 1, i % 3 === 0 ? a : 0, () => {
        if (i % 3 === 0) this.fill([[-s, 0], [0, -s * 0.7], [s * 1.6, 0], [0, s * 0.7]], shade(hex, 0.15));
        else this.fill([[-s * 0.7, -s * 0.7], [s * 0.7, -s * 0.7], [s * 0.7, s * 0.7], [-s * 0.7, s * 0.7]], shade(hex, -0.1));
      });
    }
  }

  halo(hex: number, r = 48, strength = 0.42): void {
    const c = this.ctx;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    const rgb = `${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255}`;
    g.addColorStop(0, `rgba(${rgb},${strength})`);
    g.addColorStop(0.55, `rgba(${rgb},${strength * 0.4})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(-r, -r, r * 2, r * 2);
  }
}

function centre(pts: readonly P[]): P {
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

function nearest(pts: readonly P[], to: P): P {
  return pts.reduce((best, p) => (Math.hypot(p[0] - to[0], p[1] - to[1]) < Math.hypot(best[0] - to[0], best[1] - to[1]) ? p : best));
}

/** Regular polygon helper. */
export function ngon(n: number, r: number, spin = 0, squash = 1): P[] {
  return Array.from({ length: n }, (_, i): P => {
    const a = ((i + spin) / n) * Math.PI * 2 - Math.PI / 2;
    return [Math.cos(a) * r, Math.sin(a) * r * squash];
  });
}

/** Alternating-radius star. */
export function star(points: number, outer: number, inner: number): P[] {
  return Array.from({ length: points * 2 }, (_, i): P => {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}
