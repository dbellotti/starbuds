import * as THREE from 'three';

import { PREMULTIPLIED, shared } from './materials';
import type { Rgb } from './palette';
import { Instances } from './pool';

export const Mote = { /** Tumbling faceted chip, lit. */ chip: 0, /** Camera-facing square spark. */ spark: 1 } as const;

/** Tracks which slots of a ring buffer were written since the last upload. */
class RingWriter {
  head = 0;
  private from = -1;
  private wrapped = false;

  constructor(readonly capacity: number) {}

  next(): number {
    if (this.from < 0) this.from = this.head;
    const slot = this.head;
    this.head += 1;
    if (this.head === this.capacity) {
      this.head = 0;
      this.wrapped = true;
    }
    return slot;
  }

  /** Next flush sends everything, whatever was written. */
  dirtyAll(): void {
    this.from = 0;
    this.wrapped = true;
  }

  flush(target: Instances): void {
    if (this.from < 0) return;
    if (this.wrapped) target.upload(0, this.capacity);
    else target.upload(this.from, this.head - this.from);
    this.from = -1;
    this.wrapped = false;
  }
}

function octahedron(): THREE.BufferGeometry {
  const [r, l, u, d, f, b] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const faces = [[f, r, u], [r, b, u], [b, l, u], [l, f, u], [r, f, d], [b, r, d], [l, b, d], [f, l, d]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(faces.flat(2)), 3));
  return g;
}

/**
 * Fire-and-forget particles. The CPU writes a birth record once; the vertex shader solves drag, gravity and the
 * bounce off the ground, so a thousand live particles cost nothing per frame.
 */
export class Particles extends Instances {
  private readonly ring: RingWriter;
  private lastDeath = 0;
  private used = 0;

  constructor(capacity: number) {
    super(octahedron(), new THREE.ShaderMaterial({
      name: 'particles', uniforms: shared, transparent: true, depthWrite: true, ...PREMULTIPLIED,
      vertexShader: /* glsl */ `
attribute vec4 i0; attribute vec4 i1; attribute vec4 i2; attribute vec4 i3;
uniform float uTime; uniform vec3 uRight, uUp, uKeyDir, uSky, uBounce, uKey;
varying vec3 vColor;
void main() {
  float age = uTime - i0.w;
  float k = age / i1.w;
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float drag = i3.y;
  vec3 p = i0.xyz + i1.xyz * (1.0 - exp(-drag * age)) / drag;
  p.y -= 0.5 * i3.x * age * age;
  float size = i2.w * (1.0 - k * k);
  if (p.y < size * 0.6 && i3.x > 0.0) p.y = size * 0.6;
  vec3 c = i2.rgb;
  if (i3.z > 0.5) {
    vec2 q = vec2(position.x - position.z, position.x + position.z);
    p += (uRight * q.x + uUp * q.y) * size * 0.75;
    c = mix(c, vec3(1.0), max(0.0, 0.5 - k * 2.2));
  } else {
    float a = i3.w + age * (3.0 + fract(i3.w * 7.0) * 9.0);
    float s = sin(a), o = cos(a);
    vec3 v = position * vec3(0.55, 1.15, 0.55);
    v = vec3(v.x * o - v.y * s, v.x * s + v.y * o, v.z);
    v = vec3(v.x * o - v.z * s, v.y, v.x * s + v.z * o);
    vec3 n = normalize(v + 0.001);
    float glow = step(i3.w, 0.0);
    vec3 light = mix(uBounce, uSky, n.y * 0.5 + 0.5) + uKey * max(0.0, dot(n, uKeyDir));
    c *= mix(light, vec3(0.85 + 0.4 * dot(n, uKeyDir)), glow);
    p += v * size;
  }
  vColor = c;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: 'varying vec3 vColor; void main() { gl_FragColor = vec4(vColor, 1.0); }'
    }), capacity, 20);
    this.ring = new RingWriter(capacity);
  }

  /** `glow` only matters for chips; sparks are always self-lit. */
  emit(
    mode: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, c: Rgb, size: number,
    life: number, gravity = 0, drag = 2, glow = true
  ): void {
    const d = this.data;
    const slot = this.ring.next();
    const o = slot * 16;
    const now = shared.uTime.value;
    this.used = Math.max(this.used, slot + 1);
    this.lastDeath = Math.max(this.lastDeath, now + life);
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = now;
    d[o + 4] = vx;
    d[o + 5] = vy;
    d[o + 6] = vz;
    d[o + 7] = life;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = size;
    d[o + 12] = gravity;
    d[o + 13] = drag;
    d[o + 14] = mode;
    d[o + 15] = (Math.random() * 6 + 0.1) * (glow ? -1 : 1);
  }

  flush(): void {
    this.ring.flush(this);
    this.show(shared.uTime.value < this.lastDeath ? this.used : 0);
  }

  reset(): void {
    this.data.fill(-1e6);
    this.lastDeath = 0;
    this.used = 0;
    this.ring.head = 0;
    this.ring.dirtyAll();
    this.show(0);
  }

  override dispose(): void {
    super.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/* ---------- Damage numbers ---------- */

const GLYPHS = '0123456789+-!';
/** Strokes on a 4 x 6 grid. Bevelled joins give the numerals the same cut corners as the UI panels. */
const STROKES: Record<string, number[][]> = {
  0: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0]], 1: [[0.6, 1.2, 2, 0, 2, 6]],
  2: [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2.3, 0, 6, 4, 6]], 3: [[0, 0, 4, 0, 2, 2.6, 3, 2.6, 4, 3.6, 4, 5, 3, 6, 1, 6, 0, 5]],
  4: [[3, 6, 3, 0, 0, 4.2, 4.4, 4.2]], 5: [[4, 0, 0.4, 0, 0, 2.7, 3, 2.7, 4, 3.7, 4, 5, 3, 6, 1, 6, 0, 5.2]],
  6: [[3.6, 0, 1.4, 0.6, 0, 3, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3.8, 3, 2.8, 0.2, 2.8]], 7: [[0, 0, 4, 0, 1.6, 6]],
  8: [[1, 2.9, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 2.9, 1, 2.9, 0, 3.9, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3.9, 3, 2.9]],
  9: [[3.8, 3.2, 1, 3.2, 0, 2.2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 3, 2.6, 5.4, 0.6, 6]], '+': [[2, 1.2, 2, 4.8], [0.2, 3, 3.8, 3]],
  '-': [[0.4, 3, 3.6, 3]], '!': [[2, 0, 2, 3.8], [2, 5.4, 2, 6]]
};
const CELL_W = 48;
const CELL_H = 64;

function glyphAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W * GLYPHS.length;
  canvas.height = CELL_H;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.lineJoin = 'bevel';
  g.lineCap = 'square';
  // Red = fill, green = outline coverage.
  for (const [color, width] of [['#0f0', 21], ['#ff0', 10.5]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    [...GLYPHS].forEach((ch, i) => {
      for (const line of STROKES[ch]) {
        g.beginPath();
        for (let k = 0; k < line.length; k += 2) g.lineTo(i * CELL_W + 12.5 + line[k] * 5.8, 13.5 + line[k + 1] * 6.2);
        g.stroke();
      }
    });
  }
  const t = new THREE.CanvasTexture(canvas);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Floating combat text. One instance per digit, animated entirely in the vertex shader. */
export class Numbers extends Instances {
  private readonly ring: RingWriter;
  private readonly atlas: THREE.CanvasTexture;
  private lastDeath = 0;
  private used = 0;

  constructor(capacity = 420) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const atlas = glyphAtlas();
    super(g, new THREE.ShaderMaterial({
      name: 'numbers', uniforms: { ...shared, uAtlas: { value: atlas } }, transparent: true, depthWrite: false,
      depthTest: false, ...PREMULTIPLIED,
      vertexShader: /* glsl */ `
attribute vec4 i0; attribute vec4 i1; attribute vec4 i2;
uniform float uTime; uniform vec3 uRight, uUp;
varying vec2 vUv; varying vec4 vColor;
void main() {
  float age = uTime - i0.w;
  float k = age / i1.w;
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float pop = 1.0 + 0.75 * exp(-age * 16.0) - 0.25 * exp(-age * 45.0);
  float size = i1.z * pop;
  vec3 p = i0.xyz + uUp * (26.0 * (1.0 - exp(-age * 4.0)) - 6.0 * k) + uRight * i2.w * (1.0 - exp(-age * 3.0));
  p += uRight * (i1.x + position.x - 0.5) * size * 0.66 + uUp * (position.y - 0.5) * size;
  vUv = vec2((i1.y + 0.02 + position.x * 0.96) / ${GLYPHS.length}.0, position.y);
  vColor = vec4(i2.rgb, 1.0 - smoothstep(0.65, 1.0, k));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vColor;
void main() {
  vec4 s = texture2D(uAtlas, vUv);
  float a = s.a * vColor.a;
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(vec3(0.08, 0.05, 0.1), vColor.rgb, s.r) * a, a);
}`
    }), capacity, 40, 3);
    this.atlas = atlas;
    this.ring = new RingWriter(capacity);
  }

  pop(x: number, y: number, z: number, value: number, c: Rgb, size: number, life: number, prefix = '', suffix = ''): void {
    let digits = 1;
    for (let v = value; v >= 10; v = Math.floor(v / 10)) digits += 1;
    const n = digits + prefix.length + suffix.length;
    const drift = (Math.random() - 0.5) * 22;
    let slot = 0;
    if (prefix) this.glyph(x, y, z, slot++ - (n - 1) / 2, GLYPHS.indexOf(prefix), c, size, life, drift);
    for (let i = digits - 1; i >= 0; i -= 1) {
      this.glyph(x, y, z, slot++ - (n - 1) / 2, Math.floor(value / 10 ** i) % 10, c, size, life, drift);
    }
    if (suffix) this.glyph(x, y, z, slot - (n - 1) / 2, GLYPHS.indexOf(suffix), c, size, life, drift);
  }

  private glyph(x: number, y: number, z: number, at: number, glyph: number, c: Rgb, size: number, life: number, drift: number): void {
    const d = this.data;
    const slot = this.ring.next();
    const o = slot * 12;
    const now = shared.uTime.value;
    this.used = Math.max(this.used, slot + 1);
    this.lastDeath = Math.max(this.lastDeath, now + life);
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = now;
    d[o + 4] = at;
    d[o + 5] = glyph;
    d[o + 6] = size;
    d[o + 7] = life;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = drift;
  }

  flush(): void {
    this.ring.flush(this);
    this.show(shared.uTime.value < this.lastDeath ? this.used : 0);
  }

  reset(): void {
    this.data.fill(-1e6);
    this.lastDeath = 0;
    this.used = 0;
    this.ring.head = 0;
    this.ring.dirtyAll();
    this.show(0);
  }

  override dispose(): void {
    super.dispose();
    this.atlas.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
