import { CAP, SIDE_BEARING, contoursOf, widthOf } from './glyphs';

type Rgb = [number, number, number];
const LINES = ['STARDUST', 'STAMPEDE'];
/** Per letter: vertical offset (glyph units) and rotation (radians). Hung by an animal, not a typesetter. */
const POSE: Array<Array<[number, number]>> = [
  [[0, -0.05], [0.7, 0.03], [0.4, -0.02], [0.9, 0.03], [0.5, -0.03], [-0.3, 0.02], [0.5, -0.02], [0.1, 0.05]],
  [[0.2, 0.03], [0.6, -0.03], [0, 0.02], [0.4, -0.02], [-0.2, 0.03], [0.5, -0.02], [0.1, 0.03], [0.5, -0.04]]
];
/** Where each line stands, as a fraction of the canvas height. */
const BASELINES = [0.525, 0.935];
const TOP: Rgb = [250, 233, 196];
const MID: Rgb = [226, 170, 92];
const LOW: Rgb = [160, 84, 52];
const PSI: Rgb = [79, 255, 226];

/** Where the gem hovers, as fractions of the canvas, for the DOM layer that animates it. */
export const LOGO_GEM = { x: 0.681, y: 0.12 };
export const LOGO_ASPECT = 2.1;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: Rgb): string => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(' ')})`;
/** Stable noise so the logo is identical on every boot. */
const noise = (i: number, j: number): number => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function drawLogo(canvas: HTMLCanvasElement, width: number): void {
  const height = Math.round(width / LOGO_ASPECT);
  canvas.width = Math.round(width);
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) return;
  const lengthOf = (word: string): number => [...word].reduce((sum, c) => sum + widthOf(c) + SIDE_BEARING * 1.3, 0);
  const u = (width * 0.95) / Math.max(...LINES.map(lengthOf));

  const letters: Array<{ path: Path2D; x: number; w: number; baseline: number }> = [];
  LINES.forEach((word, line) => {
    const baseline = height * BASELINES[line];
    let pen = (width - lengthOf(word) * u) / 2;
    [...word].forEach((char, index) => {
      const [dy, turn] = POSE[line][index];
      const w = widthOf(char);
      const cx = pen + (w * u) / 2;
      const cy = baseline - dy * u - (CAP * u) / 2;
      const path = new Path2D();
      for (const contour of contoursOf(char)) {
        contour.forEach(([x, y], i) => {
          const lx = (x - w / 2) * u;
          const ly = (CAP / 2 - y) * u;
          const px = cx + lx * Math.cos(turn) - ly * Math.sin(turn);
          const py = cy + lx * Math.sin(turn) + ly * Math.cos(turn);
          if (i === 0) path.moveTo(px, py);
          else path.lineTo(px, py);
        });
        path.closePath();
      }
      letters.push({ path, x: pen, w: w * u, baseline });
      pen += (w + SIDE_BEARING * 1.3) * u;
    });
  });

  // Ink silhouette, then the sawn side of the wood, then the faceted face.
  const depth = Math.max(3, Math.round(u * 1.05));
  g.lineJoin = 'bevel';
  g.fillStyle = g.strokeStyle = '#14101f';
  g.lineWidth = u * 1.1;
  for (const { path } of letters) {
    for (const d of [0, depth]) {
      g.save();
      g.translate(d * 0.35, d);
      g.stroke(path);
      g.fill(path);
      g.restore();
    }
  }
  for (const { path } of letters) {
    for (let d = depth; d > 0; d -= 1) {
      g.save();
      g.translate(d * 0.35, d);
      g.fillStyle = d > depth * 0.55 ? '#4a2520' : '#6f3a28';
      g.fill(path);
      g.restore();
    }
  }

  const gem = [LOGO_GEM.x * width, LOGO_GEM.y * height];
  const cell = u * 2.5;
  const point = (i: number, j: number): [number, number] => [
    (i + (j % 2) * 0.5 + (noise(i, j) - 0.5) * 0.8) * cell, (j + (noise(j, i + 9) - 0.5) * 0.7) * cell * 0.9
  ];
  for (const { path, x, w, baseline } of letters) {
    g.save();
    g.clip(path);
    const from = Math.floor(x / cell) - 2;
    const to = Math.ceil((x + w) / cell) + 2;
    for (let j = -1; j < height / (cell * 0.9) + 1; j += 1) {
      for (let i = from; i < to; i += 1) {
        const odd = Math.abs(j % 2) === 1;
        const a = point(i, j);
        const b = point(i + 1, j);
        const c = point(odd ? i + 1 : i, j + 1);
        const d = point(odd ? i + 2 : i + 1, j + 1);
        facet(a, b, c, i * 2 + j * 31, baseline);
        facet(b, d, c, i * 2 + 1 + j * 31, baseline);
      }
    }
    g.restore();
  }

  function facet(a: [number, number], b: [number, number], c: [number, number], seed: number, baseline: number): void {
    if (!g) return;
    const x = (a[0] + b[0] + c[0]) / 3;
    const y = (a[1] + b[1] + c[1]) / 3;
    const v = Math.max(0, Math.min(1, (y - (baseline - CAP * u)) / (CAP * u) + (noise(seed, 3) - 0.5) * 0.42));
    let colour = v < 0.45 ? mix(TOP, MID, v / 0.45) : mix(MID, LOW, (v - 0.45) / 0.55);
    const near = Math.max(0, 1 - Math.hypot(x - gem[0], y - gem[1]) / (width * 0.15));
    colour = mix(colour, PSI, near * near * 0.75);
    g.fillStyle = g.strokeStyle = css(colour);
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.lineTo(...c);
    g.closePath();
    g.fill();
    g.stroke();
  }
}
