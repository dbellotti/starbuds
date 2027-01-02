import * as THREE from 'three';

import { PREMULTIPLIED, shared } from './materials';
import type { Rgb } from './palette';
import { Instances } from './pool';

/** Ground shapes evaluated in the fragment shader. One quad each, one draw call for all of them. */
export const Shape = {
  /** Telegraphs. `t` fills them; `inner` is ring band thickness or cone full angle; `seed` 0..1 quiets one that is only part of a crowd. */
  circle: 0, line: 1, cone: 2, band: 3,
  /** Broken shock ring: `inner` = thickness. */
  shock: 4,
  /** Rough-edged patch of facets: poison, fire, spores, scorch. */
  patch: 5,
  /** Spiral arms, turning: gravity, black holes, the rift. */
  swirl: 6,
  /** Progress arc with ticks: `t` = progress, `inner` = thickness. */
  dial: 7,
  /** Soft dark blob under airborne things. */
  blob: 8,
  /** Jagged radial cracks. */
  crack: 9,
  /** Unbroken ring: `inner` = thickness. */
  ring: 10,
  /** Ground that stays dangerous, round or (`inner` 1) a strip filling its quad. `t` 0 = rims, 1 = the surface. Draw every rim first and overlapping pools join into one. */
  pool: 11,
  /** Something spilled on or torn out of the ground, ragged and uneven. Same `t` and `inner` as a pool. */
  spill: 12
} as const;

const quad = (): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

export class Decals extends Instances {
  /** Multiplies the alpha of what is added next. */
  fade = 1;

  constructor(capacity = 400) {
    super(quad(), new THREE.ShaderMaterial({
      name: 'decals', uniforms: shared, transparent: true, depthWrite: false, ...PREMULTIPLIED,
      vertexShader: /* glsl */ `
attribute vec4 i0; attribute vec4 i1; attribute vec4 i2; attribute vec4 i3;
varying vec2 vP; varying vec4 vColor; flat varying vec4 vA; flat varying vec4 vB; varying vec2 vW;
void main() {
  vec2 p = position.xz * i1.xy;
  vP = p;
  vColor = i2;
  vA = vec4(i1.zw, i3.x, i3.y);
  vB = vec4(i1.xy, i3.zw);
  float c = cos(i0.z), s = sin(i0.z);
  vW = i0.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  gl_Position = projectionMatrix * viewMatrix * vec4(i0.x + p.x * c - p.y * s, i0.w, i0.y + p.x * s + p.y * c, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vP; varying vec4 vColor; flat varying vec4 vA; flat varying vec4 vB; varying vec2 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Distance to an n-gon, so round things keep the faceted look.
float ngon(vec2 p, float n) {
  float s = 6.2831853 / n;
  float a = atan(p.y, p.x);
  return cos(floor(0.5 + a / s) * s - a) * length(p);
}
// Triangular cells: x = random per cell.
float cells(vec2 p, float size) {
  p /= size;
  p.x += p.y * 0.5;
  vec2 i = floor(p), f = p - i;
  return hash(i + step(1.0, f.x + f.y) * 0.37);
}
float lump(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
  int shape = int(vA.x + 0.5);
  float t = vA.y, inner = vA.z, seed = vA.w;
  float R = vB.z, add = vB.w;
  vec3 c = vColor.rgb;
  float a = 0.0;
  float glow = add;
  if (shape <= 3) {
    // Telegraph: dark outline, crisp hot edge, a front that reaches the edge as the hit lands.
    // The body stays thin until the last moment: several overlapping must still read as several, not as one red mass.
    float d, fill;
    if (shape == 0) { float r = ngon(vP, 28.0); d = r - R; fill = r - R * t; }
    else if (shape == 1) {
      vec2 q = abs(vP) - vB.xy + 5.0;
      d = max(q.x, q.y);
      fill = vP.x + vB.x - 5.0 - (vB.x - 5.0) * 2.0 * t;
    } else if (shape == 2) {
      float r = length(vP), ang = abs(atan(vP.y, vP.x));
      d = max(r - R, ang < 1.5708 + inner * 0.5 ? sin(clamp(ang - inner * 0.5, -1.5708, 1.5708)) * r : r);
      fill = r - R * t;
    } else {
      float r = ngon(vP, 32.0);
      d = abs(r - (R - inner * 0.5)) - inner * 0.5;
      fill = r - (R - inner) - inner * t;
    }
    float w = fwidth(d);
    // Quiet, in a crowd: same shape and place, but nothing travels across it and it never turns white.
    float loud = 1.0 - seed;
    float inside = smoothstep(w, -w, d);
    float edge = smoothstep(w, -w, abs(d + 1.5) - 1.5);
    float outline = smoothstep(w, -w, abs(d + 1.0) - 3.6) * (1.0 - edge);
    float filled = mix(t, smoothstep(w, -w, fill), loud);
    float front = smoothstep(w * 1.5, 0.0, abs(fill) - 1.1) * inside * loud;
    float chevron = shape == 1 ? step(0.62, fract((vP.x - abs(vP.y) * 0.7) / 34.0 - uTime * 0.9)) * 0.16 * loud : 0.0;
    float late = smoothstep(0.82, 1.0, t);
    float body = inside * (0.07 + filled * (0.09 + chevron + late * (0.1 + 0.26 * loud)));
    c = mix(c, mix(vColor.rgb, vec3(1.0), 0.8), max(edge * (0.35 + 0.5 * late) * loud, front * 0.7));
    a = max(body, max(edge, front * 0.8));
    c = mix(c, vec3(0.09, 0.03, 0.10), outline * (1.0 - a));
    a = max(a, outline * 0.55);
    glow = 0.0;
  } else if (shape == 4 || shape == 10) {
    float r = ngon(vP, 22.0);
    float ang = atan(vP.y, vP.x) / 6.2831853 + 0.5;
    float seg = floor(ang * 22.0);
    float thick = shape == 10 ? inner : inner * (0.55 + 0.45 * hash(vec2(seg, seed)));
    float d = abs(r - (R - thick * 0.5)) - thick * 0.5;
    float w = fwidth(r);
    a = smoothstep(w, -w, d);
    if (shape == 4) a *= step(0.16, hash(vec2(seg, seed + 3.0)));
    a = max(a, smoothstep(R - inner * 4.0, R, r) * step(r, R) * 0.22);
  } else if (shape == 5) {
    float r = length(vP);
    float cell = cells(vP, 15.0);
    float edge = R * (0.86 + 0.14 * cells(vP + 40.0, 22.0));
    float w = fwidth(r);
    a = smoothstep(w, -w, r - edge);
    float pulse = 0.5 + 0.5 * sin(uTime * (1.0 + cell * 2.0) + cell * 30.0);
    c *= 0.72 + 0.5 * cell * (0.6 + 0.4 * pulse);
    float rim = smoothstep(w, -w, abs(r - edge + 1.6) - 1.6);
    a *= 0.6 + rim * 0.4;
    c = mix(c, c * 1.7 + 0.05, rim);
  } else if (shape == 6) {
    float r = length(vP) / R;
    float ang = atan(vP.y, vP.x);
    float arm = fract((ang * 3.0) / 6.2831853 + pow(r, 0.55) * 2.3 + uTime * 0.85 + seed);
    float aa = fwidth(r) * 5.0;
    float band = smoothstep(0.42 + aa, 0.42, arm) * smoothstep(0.0, aa, arm);
    float rim = smoothstep(0.03, 0.0, abs(r - 0.97));
    a = step(r, 1.0) * (0.16 + band * (0.75 - 0.45 * r)) + rim * 0.9;
    c = mix(c, vec3(1.0), band * 0.25 * (1.0 - r));
  } else if (shape == 7) {
    float r = ngon(vP, 36.0);
    float ang = fract(atan(vP.x, -vP.y) / 6.2831853 + 1.0);
    float w = fwidth(r);
    float d = abs(r - (R - inner * 0.5)) - inner * 0.5;
    float on = step(ang, t);
    float tick = step(0.22, fract(ang * 36.0));
    a = smoothstep(w, -w, d) * mix(0.26 * tick, 1.0, on);
    a = max(a, smoothstep(w, -w, abs(r - R - 2.0) - 0.7) * 0.5);
    a = max(a, step(r, R - inner) * (0.05 + 0.07 * on));
    c = mix(c, vec3(1.0), on * 0.3 * step(R - inner, r));
  } else if (shape == 11) {
    vec2 q = abs(vP) - vB.xy + 5.0;
    float d = inner > 0.5 ? max(q.x, q.y) : ngon(vP, 9.0 + floor(hash(vec2(seed, 1.0)) * 4.0)) - R;
    float w = fwidth(d);
    if (t < 0.5) a = smoothstep(w, -w, d);
    else {
      a = smoothstep(w, -w, d + 2.6) * 0.93;
      float stripe = abs(fract((vW.x + vW.y) / 13.0) - 0.5) * 2.0;
      float sw = fwidth((vW.x + vW.y) / 13.0) * 2.0;
      float on = smoothstep(0.72 - sw, 0.72 + sw, stripe);
      c = mix(vec3(0.085, 0.045, 0.11), vColor.rgb * 0.5, on * 0.75);
    }
  } else if (shape == 12) {
    vec2 q = abs(vP) - vB.xy + 5.0;
    // Lumps are laid out on the ground itself, so spills that touch share one outline and one surface.
    float d = (inner > 0.5 ? max(q.x, q.y) : length(vP) - R) + (lump(vW / 9.0) - 0.35) * 7.0;
    float w = fwidth(d);
    if (t < 0.5) {
      a = smoothstep(w, -w, d) * 0.8;
      c = vColor.rgb * 0.28;
    } else {
      a = smoothstep(w, -w, d + 2.4) * 0.95;
      // Three flat tones, slowly folding into each other, and a wet lip along the edge.
      float depth = lump(vW / 17.0 + vec2(20.0, uTime * 0.12)) + (1.0 - inner) * 0.35 * smoothstep(-14.0, 0.0, d);
      c = vColor.rgb * (depth < 0.42 ? 0.76 : depth < 0.78 ? 0.88 : 1.0);
      c = mix(c, vColor.rgb * 1.3 + 0.06, (1.0 - inner) * 0.7 * smoothstep(w, -w, abs(d + 5.0) - 0.8) * step(0.5, lump(vW / 12.0 + 7.0)));
    }
  } else if (shape == 8) {
    float r = length(vP) / R;
    a = smoothstep(1.0, 0.45, r);
  } else {
    float r = length(vP) / R;
    float ang = atan(vP.y, vP.x);
    // Zigzag, not wave: each ray gets its own kinks, so it reads as broken ground.
    float ray = floor(ang * 9.0 / 6.2831853 + seed);
    float bend = 0.24 * (abs(fract(r * 2.3 + hash(vec2(ray, seed))) - 0.5) - 0.25) + 0.13 * (abs(fract(r * 5.7 + ray * 0.37) - 0.5) - 0.25);
    float k = abs(fract((ang + bend) * 9.0 / 6.2831853 + seed) - 0.5) * 2.0;
    float line = 1.0 - k;
    float w = 0.015 + 0.13 * (1.0 - r);
    a = step(line, w) * step(r, 0.72 + 0.28 * hash(vec2(floor((ang + bend) * 9.0 / 6.2831853 + seed), seed)));
    a = max(a, step(r, 0.07));
    c = mix(c, vec3(1.0, 0.95, 0.85), step(line, w * 0.4) * 0.4);
  }
  a *= vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * a, a * (1.0 - glow));
}`
    }), capacity, 10);
  }

  add(shape: number, x: number, z: number, angle: number, hx: number, hz: number, r: number, c: Rgb, alpha: number, t = 0, inner = 0, seed = 0, additive = 0, y = 0.9): void {
    if (this.count >= this.capacity) return;
    const d = this.data;
    const o = this.count * 16;
    this.count += 1;
    d[o] = x;
    d[o + 1] = z;
    d[o + 2] = angle;
    d[o + 3] = y;
    d[o + 4] = hx;
    d[o + 5] = hz;
    d[o + 6] = shape;
    d[o + 7] = t;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = alpha * this.fade;
    d[o + 12] = inner;
    d[o + 13] = seed;
    d[o + 14] = r;
    d[o + 15] = additive;
  }

  /** Any round shape: the quad is sized with a little room for its outline. */
  round(shape: number, x: number, z: number, r: number, c: Rgb, alpha: number, t = 0, inner = 0, seed = 0, additive = 0, angle = 0): void {
    this.add(shape, x, z, angle, r + 5, r + 5, r, c, alpha, t, inner, seed, additive);
  }

  override dispose(): void {
    super.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Pools of light. Screen blending saturates instead of stacking, so forty effects in one spot never burn out to white. */
export class Lights extends Instances {
  /** Multiplies the power of what is added next. */
  fade = 1;

  constructor(capacity = 220) {
    super(quad(), new THREE.ShaderMaterial({
      name: 'lights', uniforms: shared, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
attribute vec4 i0; attribute vec4 i1;
varying vec2 vP; varying vec3 vColor;
void main() {
  vP = position.xz;
  vColor = i1.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(i0.x + position.x * i0.z, 0.6, i0.y + position.z * i0.z, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec2 vP; varying vec3 vColor;
void main() {
  float r = dot(vP, vP);
  if (r > 1.0) discard;
  float k = 1.0 - r;
  gl_FragColor = vec4(min(vColor * k * k * 0.34, 0.62), 1.0);
}`
    }), capacity, 5, 2);
  }

  add(x: number, z: number, r: number, c: Rgb, power: number): void {
    if (this.count >= this.capacity || power <= 0) return;
    const k = power * this.fade;
    const d = this.data;
    const o = this.count * 8;
    this.count += 1;
    d[o] = x;
    d[o + 1] = z;
    d[o + 2] = r;
    d[o + 4] = c[0] * k;
    d[o + 5] = c[1] * k;
    d[o + 6] = c[2] * k;
  }

  override dispose(): void {
    super.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
