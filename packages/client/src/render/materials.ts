import * as THREE from 'three';

import { KEY_DIRECTION, type Palette } from './palette';

/** Uniform objects shared by every world material, so one write per frame reaches all of them. */
export const shared = {
  uTime: { value: 0 },
  /** What the camera looks at. Dusk closes in with distance from it. */
  uFocus: { value: new THREE.Vector3() },
  /** x: where falloff starts, y: where it ends. */
  uFall: { value: new THREE.Vector2(330, 700) },
  uFog: { value: new THREE.Vector3() },
  uSky: { value: new THREE.Vector3() },
  uBounce: { value: new THREE.Vector3() },
  uKey: { value: new THREE.Vector3() },
  uKeyDir: { value: new THREE.Vector3(...KEY_DIRECTION) },
  /** Things that part the crops: x, z, radius. */
  uPush: { value: Array.from({ length: 4 }, () => new THREE.Vector3(1e6, 1e6, 0)) },
  /** Local hero on screen: pixel x, y, clip-space w, reveal radius in pixels. */
  uHero: { value: new THREE.Vector4(0, 0, 0, 1) },
  /** The same for the boss: a fight cannot be read through a silo. */
  uBoss: { value: new THREE.Vector4(0, 0, 0, 1) },
  /** The same for the others at this computer. */
  uFriends: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 1)) },
  uRight: { value: new THREE.Vector3(1, 0, 0) },
  uUp: { value: new THREE.Vector3(0, 1, 0) }
};

export function applyPalette(p: Palette): void {
  shared.uFog.value.set(...p.fog);
  shared.uSky.value.set(...p.sky);
  shared.uBounce.value.set(...p.bounce);
  shared.uKey.value.set(...p.key);
}

export const FALLOFF = /* glsl */ `
uniform vec3 uFocus; uniform vec2 uFall; uniform vec3 uFog;
float falloff(vec3 w) { vec3 d = w - uFocus; return smoothstep(uFall.x, uFall.y, length(vec2(d.x * 0.78, d.z))); }
`;

/** Terrain and props: light is already in the vertex colours, so this is about as cheap as a shader gets. */
export function createStaticMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'world', uniforms: shared,
    vertexShader: /* glsl */ `
attribute vec4 aColor; attribute vec4 aAux;
uniform float uTime; uniform vec3 uPush[4]; uniform vec4 uHero, uBoss, uFriends[3];
varying vec3 vColor; varying vec2 vOver; varying vec3 vOverFriends;
${FALLOFF}
void main() {
  vec3 p = position;
  float h = aAux.x * max(0.0, p.y);
  if (aAux.x > 0.0) {
    float gust = sin(uTime * 1.3 + p.x * 0.013 + p.z * 0.021) + 0.5 * sin(uTime * 2.9 + p.x * 0.05);
    p.x += gust * h * 0.09;
    p.z += gust * h * 0.03;
    for (int i = 0; i < 4; i++) {
      vec2 d = p.xz - uPush[i].xy;
      float k = smoothstep(uPush[i].z, 0.0, length(d)) * step(0.5, aAux.x);
      p.xz += normalize(d + 0.01) * k * h * 0.8;
      p.y -= k * h * 0.55;
    }
  }
  vec3 c = aColor.rgb;
  float wave = sin(uTime * (0.7 + aAux.w) + aAux.w * 40.0);
  c *= 1.0 + aAux.z * wave * 0.075;
  c += aAux.z * smoothstep(0.95, 1.0, wave) * 0.07;
  c *= 1.0 + aAux.y * (1.0 - aAux.z) * 0.1 * sin(uTime * 1.7 + p.x * 0.05);
  vColor = mix(c, uFog, falloff(p) * (1.0 - aAux.y * 0.35));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vOver = step(5.0, p.y) * step(gl_Position.w, vec2(uHero.z, uBoss.z) - 12.0);
  vOverFriends = step(5.0, p.y) * step(gl_Position.w, vec3(uFriends[0].z, uFriends[1].z, uFriends[2].z) - 12.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec4 uHero, uBoss, uFriends[3];
varying vec3 vColor; varying vec2 vOver; varying vec3 vOverFriends;
void main() {
  // Screen-door holes so scenery never hides anybody playing here or the boss.
  if (max(max(vOver.x, vOver.y), max(vOverFriends.x, max(vOverFriends.y, vOverFriends.z))) > 0.5) {
    ivec2 q = ivec2(gl_FragCoord.xy) & 3;
    int m = (q.x ^ q.y) & 1, a = ((q.x ^ q.y) >> 1) & 1;
    float bayer = float(8 * m + 4 * (q.y & 1) + 2 * a + ((q.y >> 1) & 1)) / 16.0;
    float hero = vOver.x > 0.5 ? distance(gl_FragCoord.xy, uHero.xy) / uHero.w : 2.0;
    float boss = vOver.y > 0.5 ? distance(gl_FragCoord.xy, uBoss.xy) / uBoss.w : 2.0;
    float near = min(hero, boss);
    for (int i = 0; i < 3; i++) if (vOverFriends[i] > 0.5) near = min(near, distance(gl_FragCoord.xy, uFriends[i].xy) / uFriends[i].w);
    float keep = smoothstep(0.55, 1.0, near);
    if (keep <= bayer * 0.96 + 0.02) discard;
  }
  gl_FragColor = vec4(vColor, 1.0);
}`
  });
}

/** Cast shadows multiply the ground once: the stencil stops overlapping silhouettes from stacking. */
export function createShadowMaterial(): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: 'shadow', uniforms: { ...shared, uShade: { value: new THREE.Vector3(0.6, 0.6, 0.7) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp,
    vertexShader: /* glsl */ `
varying float vFall;
${FALLOFF}
void main() { vFall = falloff(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform vec3 uShade; varying float vFall;
void main() { gl_FragColor = vec4(mix(uShade, vec3(1.0), vFall), 1.0); }`
  });
  return m;
}

/**
 * Instanced faceted meshes. Layout: position + yaw | scale + pitch | colour + alpha | glow, roll, additive, own-colour.
 * Models face +x, matching sim angles.
 */
const POOL_VERTEX = /* glsl */ `
attribute vec4 aColor;
attribute vec4 i0; attribute vec4 i1; attribute vec4 i2; attribute vec4 i3;
uniform vec3 uSky, uBounce, uKey, uKeyDir;
varying vec4 vColor;
${FALLOFF}
vec3 turn(vec3 p) {
  float cr = cos(i3.y), sr = sin(i3.y);
  p = vec3(p.x, p.y * cr - p.z * sr, p.y * sr + p.z * cr);
  float cp = cos(i1.w), sp = sin(i1.w);
  p = vec3(p.x * cp - p.y * sp, p.x * sp + p.y * cp, p.z);
  float cy = cos(i0.w), sy = sin(i0.w);
  return vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
}
void main() {
  vec3 w = turn(position * i1.xyz) + i0.xyz;
  vec3 n = normalize(turn(normal.xyz / i1.xyz));
  float ndl = dot(n, uKeyDir);
  vec3 light = mix(uBounce, uSky, n.y * 0.5 + 0.5) + uKey * max(0.0, ndl);
  vec3 base = aColor.rgb * mix(i2.rgb, vec3(1.0), i3.w);
  // Self-lit things keep their facets: light still picks a side, it just never goes dark.
  vec3 hot = base * (0.86 + 0.34 * ndl) + max(0.0, ndl - 0.72) * 0.7;
  float glow = max(i3.x, aColor.a);
  vec3 c = mix(mix(base * light, uFog, falloff(w)), hot, glow);
  float add = i3.z;
  vColor = vec4(c * i2.a, i2.a * (1.0 - add));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FLAT_FRAGMENT = 'varying vec4 vColor; void main() { gl_FragColor = vColor; }';

export function createPoolMaterial(transparent: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: transparent ? 'pool-glass' : 'pool', uniforms: shared, vertexShader: POOL_VERTEX, fragmentShader: FLAT_FRAGMENT,
    transparent, depthWrite: !transparent, side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    ...PREMULTIPLIED
  });
}

export const PREMULTIPLIED = {
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
} as const;
