import * as THREE from 'three';

import type { Rig } from './kit';
import { Pose } from './pose';

/** Floats per instance: base, flash, dissolve, awakened | tint rgb, tint amount | psi rgb, rim strength. */
const INSTANCE_FLOATS = 12;
const BONE_WIDTH = 1024;
const BONE_ROWS = 10;

/** All creatures' bones for the frame live in one float texture, so there is a single upload. */
export class BoneTexture {
  readonly data = new Float32Array(BONE_WIDTH * BONE_ROWS * 4);
  readonly texture: THREE.DataTexture;
  /** In texels. */
  private used = 0;

  constructor() {
    this.texture = new THREE.DataTexture(this.data, BONE_WIDTH, BONE_ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  begin(): void {
    this.used = 0;
  }

  /** Returns the first texel, or -1 when full. */
  allocate(bones: number): number {
    const at = this.used;
    if (at + bones * 3 > BONE_WIDTH * BONE_ROWS) return -1;
    this.used += bones * 3;
    return at;
  }

  end(): void {
    this.texture.needsUpdate = true;
  }
}

export interface Lighting {
  sky: THREE.Color;
  ground: THREE.Color;
  key: THREE.Color;
  /** Towards the light. */
  keyDirection: THREE.Vector3;
}

const VERTEX = /* glsl */ `
precision highp float;
precision highp int;
uniform highp sampler2D uBones;
uniform vec3 uSky, uGround, uKey, uKeyDir;
uniform float uTime;
uniform vec2 uLean;
attribute vec3 aCentre;
attribute vec4 aColor;
attribute vec2 aTag;
attribute vec4 iState;
attribute vec4 iTint;
attribute vec4 iPsi;
varying vec3 vColor;

const vec3 HOSTILE = vec3(1.0, 0.047, 0.258);

vec3 toLinear(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }

void main() {
  int base = int(iState.x + 0.5) + int(aTag.x + 0.5) * 3;
  ivec2 uv = ivec2(base % ${BONE_WIDTH}, base / ${BONE_WIDTH});
  vec4 r0 = texelFetch(uBones, uv, 0);
  uv = ivec2((base + 1) % ${BONE_WIDTH}, (base + 1) / ${BONE_WIDTH});
  vec4 r1 = texelFetch(uBones, uv, 0);
  uv = ivec2((base + 2) % ${BONE_WIDTH}, (base + 2) / ${BONE_WIDTH});
  vec4 r2 = texelFetch(uBones, uv, 0);

  float seed = fract(sin(dot(aCentre, vec3(12.99, 78.23, 37.72))) * 4375.85);
  float gone = clamp(iState.z * 1.6 - seed * 0.6, 0.0, 1.0);
  vec4 p = vec4(mix(position, aCentre + normal.xyz * gone * 9.0, gone), 1.0);
  p.y += gone * gone * 14.0 * seed;
  vec3 world = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  vec3 n = normalize(vec3(dot(r0.xyz, normal.xyz), dot(r1.xyz, normal.xyz), dot(r2.xyz, normal.xyz)) + 1e-5);
  // Undo the lean, so facets are lit as the upright model would be.
  n = normalize(vec3(n.x - uLean.x * n.y, n.y, n.z - uLean.y * n.y));

  vec3 albedo = toLinear(aColor.rgb);
  float shade = aColor.a;
  float ndl = dot(n, uKeyDir);
  vec3 light = mix(uGround, uSky, n.y * 0.5 + 0.5) * (0.35 + 0.65 * shade);
  light += uKey * max(0.0, ndl * 0.8 + 0.2) * (0.4 + 0.6 * shade);
  // Shadow side drifts towards cool ink, the way the concept paintings do it.
  vec3 lit = albedo * light + uSky * 0.018 * (1.0 - max(0.0, ndl));

  vec3 view = normalize(cameraPosition - world);
  float fresnel = 1.0 - max(0.0, dot(n, view));
  lit = mix(lit, iTint.rgb * (0.25 + 0.75 * light), iTint.a);
  lit += iPsi.rgb * iPsi.w * fresnel * fresnel * fresnel * (0.6 + 0.4 * n.y);

  int mat = int(aTag.y + 0.5);
  float facet = 0.78 + 0.32 * ndl;
  float awake = iState.w;
  if (mat == 1) lit = albedo * facet * 1.25;
  else if (mat == 2) lit = mix(albedo * facet, HOSTILE * 1.25, awake);
  else if (mat == 3) lit = mix(lit, HOSTILE * (0.75 + 0.35 * sin(uTime * 3.0 + seed * 6.0)), awake);
  else if (mat == 4) lit = mix(iPsi.rgb, vec3(1.0), max(0.0, facet - 0.82) * 0.9) * (0.35 + 0.85 * aColor.g) * (0.75 + 0.4 * facet);

  lit = mix(lit, vec3(1.0, 0.93, 0.85), iState.y);
  lit = mix(lit, iPsi.rgb * 1.3, smoothstep(0.0, 0.5, gone));
  vColor = lit;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createCreatureMaterial(bones: BoneTexture, light: Lighting, time: { value: number }, lean = { value: new THREE.Vector2() }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'creatures',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uBones: { value: bones.texture },
      uSky: { value: light.sky },
      uGround: { value: light.ground },
      uKey: { value: light.key },
      uKeyDir: { value: light.keyDirection },
      uTime: time,
      uLean: lean
    }
  });
}

/** Draws every instance of one rig in a single call. */
export class RigBatch {
  readonly mesh: THREE.Mesh;
  readonly pose: Pose;
  private readonly instances: Float32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private count = 0;

  constructor(readonly rig: Rig, material: THREE.Material, private readonly bones: BoneTexture, capacity: number) {
    this.pose = new Pose(rig);
    this.instances = new Float32Array(capacity * INSTANCE_FLOATS);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.instances, INSTANCE_FLOATS, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    // Own geometry object, shared vertex data: the portrait renderer draws the same rigs in another context.
    this.geometry = new THREE.InstancedBufferGeometry();
    for (const name of Object.keys(rig.geometry.attributes)) this.geometry.setAttribute(name, rig.geometry.getAttribute(name));
    this.geometry.setAttribute('iState', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    this.geometry.setAttribute('iTint', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    this.geometry.setAttribute('iPsi', new THREE.InterleavedBufferAttribute(this.buffer, 4, 8));
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** Resolves the current pose for a new instance. Returns the instance array offset, or -1 when full. */
  add(x: number, y: number, z: number, yaw: number, scale: number): number {
    const o = this.count * INSTANCE_FLOATS;
    if (o >= this.instances.length) return -1;
    const texel = this.bones.allocate(this.pose.count);
    if (texel < 0) return -1;
    this.pose.resolve(this.bones.data, texel * 4, x, y, z, yaw, scale);
    this.instances[o] = texel;
    this.count++;
    return o;
  }

  /** Raw instance floats, laid out as documented on INSTANCE_FLOATS. */
  get data(): Float32Array {
    return this.instances;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * INSTANCE_FLOATS);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
