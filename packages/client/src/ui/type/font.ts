import { GLYPHS, SIDE_BEARING, contoursOf, widthOf } from './glyphs';

/**
 * Packs the glyph polygons into a real TrueType font in memory, so headings are ordinary text:
 * selectable, crisp at any scale, and nothing is downloaded.
 */
const SCALE = 70;
const EM = 1000;
const ASCENT = 800;
const DESCENT = -200;

class Bytes {
  private data: number[] = [];
  get length(): number {
    return this.data.length;
  }
  u8(...values: number[]): this {
    for (const v of values) this.data.push(v & 255);
    return this;
  }
  u16(...values: number[]): this {
    for (const v of values) this.data.push((v >> 8) & 255, v & 255);
    return this;
  }
  u32(...values: number[]): this {
    for (const v of values) this.data.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
    return this;
  }
  text(value: string): this {
    for (const c of value) this.data.push(c.charCodeAt(0));
    return this;
  }
  pad(): this {
    while (this.data.length % 4) this.data.push(0);
    return this;
  }
  add(other: Bytes): this {
    for (const b of other.data) this.data.push(b);
    return this;
  }
  sum(): number {
    let total = 0;
    for (let i = 0; i < this.data.length; i += 4) {
      total = (total + (((this.data[i] << 24) | ((this.data[i + 1] ?? 0) << 16) | ((this.data[i + 2] ?? 0) << 8) |
        (this.data[i + 3] ?? 0)) >>> 0)) >>> 0;
    }
    return total;
  }
  buffer(): ArrayBuffer {
    return new Uint8Array(this.data).buffer;
  }
}

export function buildFont(): ArrayBuffer {
  const chars = [' ', ...Object.keys(GLYPHS)];
  const codes = new Map<number, number>();
  chars.forEach((char, i) => {
    codes.set(char.charCodeAt(0), i + 1);
    codes.set(char.toLowerCase().charCodeAt(0), i + 1);
  });
  codes.set(0x2019, chars.indexOf("'") + 1);
  codes.set(0xa0, 1);

  const glyf = new Bytes();
  const loca = new Bytes().u32(0, 0);
  const hmtx = new Bytes().u16(500, 0);
  let maxPoints = 0;
  let maxContours = 0;
  let bounds = [0, 0, 0, 0];

  for (const char of chars) {
    const contours = contoursOf(char).map((c) =>
      c.map(([x, y]) => [Math.round((x + SIDE_BEARING) * SCALE), Math.round(y * SCALE)] as const));
    const points = contours.flat();
    let xMin = 0;
    if (points.length > 0) {
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      xMin = Math.min(...xs);
      const box = [xMin, Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      bounds = [
        Math.min(bounds[0], box[0]), Math.min(bounds[1], box[1]), Math.max(bounds[2], box[2]), Math.max(bounds[3], box[3])
      ];
      glyf.u16(contours.length, ...box);
      let end = -1;
      for (const c of contours) glyf.u16((end += c.length));
      glyf.u16(0);
      for (let i = 0; i < points.length; i += 1) glyf.u8(1);
      for (const axis of [0, 1] as const) {
        let last = 0;
        for (const p of points) {
          glyf.u16(p[axis] - last);
          last = p[axis];
        }
      }
      glyf.pad();
      maxPoints = Math.max(maxPoints, points.length);
      maxContours = Math.max(maxContours, contours.length);
    }
    loca.u32(glyf.length);
    hmtx.u16(Math.round((widthOf(char) + SIDE_BEARING * 2) * SCALE), xMin);
  }
  const count = chars.length + 1;

  // cmap format 4, one segment per character: wasteful, tiny and impossible to get wrong.
  const sorted = [...codes.entries()].sort((a, b) => a[0] - b[0]);
  const segments = sorted.length + 1;
  const power = Math.floor(Math.log2(segments));
  const range = 2 * 2 ** power;
  const cmap = new Bytes().u16(0, 1, 3, 1).u32(12).u16(4, 16 + segments * 8, 0, segments * 2, range, power, segments * 2 - range);
  cmap.u16(...sorted.map(([code]) => code), 0xffff, 0, ...sorted.map(([code]) => code), 0xffff);
  cmap.u16(...sorted.map(([code, glyph]) => glyph - code), 1, ...new Array<number>(segments).fill(0));

  const family = 'Starbuds Cut';
  const names: Array<[number, string]> = [[1, family], [2, 'Regular'], [3, family], [4, family], [5, 'Version 1.0'], [6, 'StarbudsCut']];
  const name = new Bytes().u16(0, names.length, 6 + names.length * 12);
  const strings = new Bytes();
  for (const [id, value] of names) {
    name.u16(3, 1, 0x409, id, value.length * 2, strings.length);
    for (const c of value) strings.u16(c.charCodeAt(0));
  }
  name.add(strings);

  const head = (adjust: number): Bytes => new Bytes().u32(0x10000, 0x10000, adjust, 0x5f0f3cf5).u16(3, EM)
    .u32(0, 0, 0, 0).u16(...bounds, 0, 8, 2, 1, 0);
  const tables = (adjust: number): Array<[string, Bytes]> => [
    ['OS/2', new Bytes().u16(4, 600, 700, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 250, 0).u8(...new Array<number>(10).fill(0))
      .u32(1, 0, 0, 0).text('STAR').u16(0x40, 0x20, 0x2019, ASCENT, DESCENT, 0, ASCENT, -DESCENT).u32(1, 0).u16(700, 700, 0, 32, 1)],
    ['cmap', cmap],
    ['glyf', glyf],
    ['head', head(adjust)],
    ['hhea', new Bytes().u32(0x10000).u16(ASCENT, DESCENT, 0, 900, 0, 0, bounds[2], 1, 0, 0, 0, 0, 0, 0, 0, count)],
    ['hmtx', hmtx],
    ['loca', loca],
    ['maxp', new Bytes().u32(0x10000).u16(count, maxPoints, maxContours, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)],
    ['name', name],
    ['post', new Bytes().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0)]
  ];

  const assemble = (adjust: number): Bytes => {
    const list = tables(adjust);
    const out = new Bytes().u32(0x10000).u16(list.length, 128, 3, list.length * 16 - 128);
    const body = new Bytes();
    for (const [tag, bytes] of list) {
      out.text(tag).u32(bytes.sum(), 12 + list.length * 16 + body.length, bytes.length);
      body.add(bytes).pad();
    }
    return out.add(body);
  };
  return assemble((0xb1b0afba - assemble(0).sum()) >>> 0).buffer();
}

export function installFont(): void {
  const face = new FontFace('Starbuds Cut', buildFont());
  document.fonts.add(face);
  face.load().catch((error: unknown) => console.warn('Display font failed; using the fallback', error));
}
