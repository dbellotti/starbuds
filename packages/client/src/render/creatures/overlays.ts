import * as THREE from 'three';

/** Growable-free instanced quad/mesh batch with an interleaved float buffer. */
class Batch {
  readonly mesh: THREE.Mesh;
  readonly data: Float32Array;
  count = 0;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly geometry: THREE.InstancedBufferGeometry;

  constructor(base: THREE.BufferGeometry, material: THREE.Material, readonly stride: number, capacity: number) {
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = base.index;
    for (const name of Object.keys(base.attributes)) this.geometry.setAttribute(name, base.attributes[name]);
    this.data = new Float32Array(stride * capacity);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, stride, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < stride; i += 4) {
      this.geometry.setAttribute(`i${i / 4}`, new THREE.InterleavedBufferAttribute(this.buffer, 4, i));
    }
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Offset of a fresh instance, or -1 when full. */
  next(): number {
    const o = this.count * this.stride;
    if (o >= this.data.length) return -1;
    this.count++;
    return o;
  }

  flush(count = this.count): void {
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    if (count === 0) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, count * this.stride);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function discGeometry(segments: number): THREE.BufferGeometry {
  // Centre + inner ring at full strength, outer ring at zero: a soft blob without a texture.
  const pos: number[] = [0, 0, 1];
  const index: number[] = [];
  for (const [r, a] of [[0.55, 0.85], [1, 0]]) {
    for (let i = 0; i < segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      pos.push(Math.cos(t) * r, Math.sin(t) * r, a);
    }
  }
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    const a = 1 + i, b = 1 + j, c = 1 + segments + i, d = 1 + segments + j;
    index.push(0, b, a, a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

/** Soft ellipses on the ground: contact shadows, plus coloured pools of light under heroes and elites. */
export class Shadows {
  private readonly batch: Batch;
  constructor(capacity: number) {
    this.batch = new Batch(discGeometry(12), new THREE.ShaderMaterial({
      name: 'creature-shadows',
      vertexShader: /* glsl */ `
        attribute vec4 i0; // x, z, half length, half width
        attribute vec4 i1; // cos yaw, sin yaw, strength, unused
        attribute vec4 i2; // rgb of light pools, 1 = light
        varying vec4 vC;
        void main() {
          vec2 p = position.xy * i0.zw;
          vec3 w = vec3(i0.x + p.x * i1.x - p.y * i1.y, 0.35 + i2.w * 0.1, i0.y + p.x * i1.y + p.y * i1.x);
          float a = position.z * i1.z;
          vC = i2.w > 0.5 ? vec4(i2.rgb * a, 0.0) : vec4(vec3(0.012, 0.008, 0.022) * a, a);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vC;
        void main() { gl_FragColor = vC; }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor
    }), 12, capacity);
    this.batch.mesh.renderOrder = 1;
  }
  get mesh(): THREE.Mesh {
    return this.batch.mesh;
  }
  begin(): void {
    this.batch.count = 0;
  }
  add(x: number, z: number, length: number, width: number, yaw: number, strength: number): void {
    const o = this.batch.next();
    if (o < 0) return;
    const d = this.batch.data;
    d[o] = x;
    d[o + 1] = z;
    d[o + 2] = length;
    d[o + 3] = width;
    d[o + 4] = Math.cos(yaw);
    d[o + 5] = Math.sin(yaw);
    d[o + 6] = strength;
    d[o + 7] = d[o + 8] = d[o + 9] = d[o + 10] = d[o + 11] = 0;
  }
  /** Additive pool of light. Colour is linear. */
  glow(x: number, z: number, radius: number, r: number, g: number, b: number, strength: number): void {
    const o = this.batch.next();
    if (o < 0) return;
    this.batch.data.set([x, z, radius, radius, 1, 0, strength, 0, r, g, b, 1], o);
  }
  end(): void {
    this.batch.flush();
  }
  dispose(): void {
    this.batch.dispose();
  }
}

/** Faceted gems and their halos, in one premultiplied-alpha draw: gem facets are opaque, halo vertices additive. */
export class Gems {
  private readonly batch: Batch;
  constructor(capacity: number, light: { keyDirection: THREE.Vector3 }) {
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const pos: number[] = [];
    const nor: number[] = [];
    // The halo comes first so the gem paints over it.
    const seg = 14;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const b = ((i + 1) / seg) * Math.PI * 2;
      pos.push(0, 0, 0, Math.cos(a), Math.sin(a), 0, Math.cos(b), Math.sin(b), 0);
      nor.push(2, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    const p = ico.getAttribute('position');
    const n = ico.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    this.batch = new Batch(g, new THREE.ShaderMaterial({
      name: 'creature-gems',
      uniforms: { uKeyDir: { value: light.keyDirection } },
      vertexShader: /* glsl */ `
        uniform vec3 uKeyDir;
        attribute vec4 i0; // position, gem radius
        attribute vec4 i1; // rgb, halo strength
        attribute vec4 i2; // halo radius, spin, stretch, 0
        varying vec4 vC;
        void main() {
          // Halo vertices carry normals of length 0 (rim) or 2 (centre); gem normals are unit length.
          float len = length(normal);
          bool halo = len < 0.5 || len > 1.5;
          vec4 mv;
          if (halo) {
            mv = viewMatrix * vec4(i0.xyz, 1.0);
            mv.xy += position.xy * i2.x;
            // Sit behind the creature so the glow haloes it instead of washing it out.
            mv.z -= i2.x * 0.7;
            vC = vec4(i1.rgb * i1.w, len > 1.5 ? -1.0 : 0.0);
          } else {
            float c = cos(i2.y), s = sin(i2.y);
            vec3 q = vec3(position.x * c + position.z * s, position.y * i2.z, position.z * c - position.x * s);
            vec3 n = vec3(normal.x * c + normal.z * s, normal.y, normal.z * c - normal.x * s);
            mv = viewMatrix * vec4(i0.xyz + q * i0.w, 1.0);
            float l = dot(n, uKeyDir) * 0.5 + 0.5;
            vC = vec4(mix(i1.rgb * (0.4 + 0.75 * l), vec3(1.0), smoothstep(0.78, 1.0, l) * 0.55), 1.0);
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vC;
        void main() {
          gl_FragColor = vC.a > 0.5 ? vC : vec4(vC.rgb * -vC.a * vC.a * vC.a, 0.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor
    }), 12, capacity);
    this.batch.mesh.renderOrder = 6;
  }
  get mesh(): THREE.Mesh {
    return this.batch.mesh;
  }
  begin(): void {
    this.batch.count = 0;
  }
  /** `gem` or `halo` radius may be 0. Colour is linear. */
  add(
    x: number, y: number, z: number, gem: number, halo: number, r: number, g: number, b: number, glow: number,
    spin: number, stretch = 1.15
  ): void {
    const o = this.batch.next();
    if (o < 0) return;
    const d = this.batch.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = gem;
    d[o + 4] = r;
    d[o + 5] = g;
    d[o + 6] = b;
    d[o + 7] = glow;
    d[o + 8] = halo;
    d[o + 9] = spin;
    d[o + 10] = stretch;
    d[o + 11] = 0;
  }
  end(): void {
    this.batch.flush();
  }
  dispose(): void {
    this.batch.dispose();
  }
}

/** Screen-facing health bars for damaged elites and bosses. */
export class Bars {
  private readonly batch: Batch;
  constructor(capacity: number) {
    const g = new THREE.PlaneGeometry(1, 1);
    this.batch = new Batch(g, new THREE.ShaderMaterial({
      name: 'creature-bars',
      vertexShader: /* glsl */ `
        attribute vec4 i0; // position, half width
        attribute vec4 i1; // hp, shield, ghost hp, half height
        varying vec2 vP; varying vec4 vV; varying float vR;
        void main() {
          vec4 mv = viewMatrix * vec4(i0.xyz, 1.0);
          vP = position.xy * 2.0; vV = i1; vR = i0.w / i1.w;
          mv.xy += vP * vec2(i0.w, i1.w);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vV; varying float vR;
        void main() {
          float px = vP.x * vR;
          // Cut corners, like the rest of the UI.
          if (abs(px) + abs(vP.y) > vR + 0.25) discard;
          float edge = max(abs(px) - vR + 1.0, abs(vP.y));
          float t = vP.x * vR / (vR - 0.45) * 0.5 + 0.5;
          vec3 c = vec3(0.055, 0.035, 0.075);
          if (edge < 0.55) {
            c = t < vV.x ? (vV.z < 0.0 ? vec3(0.42, 0.80, 0.36) : vec3(0.86, 0.20, 0.22)) : t < vV.z ? vec3(0.95, 0.85, 0.62) : vec3(0.13, 0.08, 0.14);
            if (vP.y > 0.0 && t < vV.x) c *= 1.25;
            if (vP.y > 0.1 && t < vV.y) c = vec3(0.45, 0.85, 0.95);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      transparent: true
    }), 8, capacity);
    this.batch.mesh.renderOrder = 20;
  }
  get mesh(): THREE.Mesh {
    return this.batch.mesh;
  }
  begin(): void {
    this.batch.count = 0;
  }
  /** A negative `ghost` makes it a friend's: green, and nothing trails behind. */
  add(x: number, y: number, z: number, halfWidth: number, hp: number, shield: number, ghost: number): void {
    const o = this.batch.next();
    if (o < 0) return;
    const d = this.batch.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = halfWidth;
    d[o + 4] = hp;
    d[o + 5] = shield;
    d[o + 6] = ghost;
    d[o + 7] = 1.7;
  }
  end(): void {
    this.batch.flush();
  }
  dispose(): void {
    this.batch.dispose();
  }
}

/** Five drops over a bleeding enemy, one lit for each bleed. With Arterial a full set burns bright; when a dive would cash it in, it beats. */
export class Wounds {
  private readonly batch: Batch;
  constructor(capacity: number) {
    this.batch = new Batch(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      name: 'creature-wounds',
      vertexShader: /* glsl */ `
        attribute vec4 i0; // position, half width
        attribute vec4 i1; // bleeds, full set, beat, unused
        varying vec2 vP; varying vec3 vV;
        void main() {
          vec4 mv = viewMatrix * vec4(i0.xyz, 1.0);
          // Five cells of two units each, with a unit of margin for the glow.
          vP = position.xy * vec2(12.0, 4.0);
          vV = i1.xyz;
          mv.xy += vP * i0.w / 5.0 * (1.0 + 0.3 * i1.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec3 vV;
        void main() {
          float cell = clamp(floor((vP.x + 5.0) / 2.0), 0.0, 4.0);
          vec2 q = vec2(vP.x + 4.0 - cell * 2.0, vP.y);
          // A cut gem with a long tip: a drop, in the facets the rest of the game is made of.
          float d = abs(q.x) * 1.25 + (q.y > 0.0 ? q.y * 0.72 : -q.y * 1.05);
          float lit = step(cell + 0.5, vV.x);
          vec3 c = vec3(0.16, 0.05, 0.09);
          if (lit > 0.5) {
            c = mix(vec3(0.90, 0.13, 0.15), vec3(1.0, 0.45, 0.16), vV.y);
            c = mix(c, vec3(1.0, 0.82, 0.5), max(vV.z * 0.25, vV.y * step(d, 0.34)));
            if (q.x < 0.0) c *= 1.18;
          }
          float inside = step(d, 0.78);
          float rim = step(d, 1.12);
          float glow = lit * vV.y * (0.35 + 0.45 * vV.z) * smoothstep(2.0, 0.9, d);
          float a = max(rim, glow);
          if (a < 0.02) discard;
          vec3 dark = vec3(0.055, 0.03, 0.06);
          gl_FragColor = vec4(rim > 0.5 ? mix(dark, c, inside) : vec3(1.0, 0.3, 0.12), a);
        }`,
      depthTest: false,
      depthWrite: false,
      transparent: true
    }), 8, capacity);
    this.batch.mesh.renderOrder = 21;
  }
  get mesh(): THREE.Mesh {
    return this.batch.mesh;
  }
  begin(): void {
    this.batch.count = 0;
  }
  /** `beat` is 0..1. */
  add(x: number, y: number, z: number, halfWidth: number, bleeds: number, full: boolean, beat: number): void {
    const o = this.batch.next();
    if (o < 0) return;
    this.batch.data.set([x, y, z, halfWidth, bleeds, full ? 1 : 0, beat, 0], o);
  }
  end(): void {
    this.batch.flush();
  }
  dispose(): void {
    this.batch.dispose();
  }
}

const DEBRIS_LIFE = 1.1;

/** Tumbling facets. Motion is analytic in the vertex shader, so a burst costs one buffer write. */
export class Debris {
  private readonly batch: Batch;
  private readonly time = { value: 0 };
  private cursor = 0;
  private live = 0;
  private dirty = false;

  constructor(private readonly capacity: number, light: { keyDirection: THREE.Vector3 }) {
    const g = new THREE.BufferGeometry();
    // A squashed tetrahedron: reads as a chipped facet from any side.
    const v = [[1, 0, -0.5], [-0.9, 0.1, -0.7], [0, -0.1, 1], [0, 0.55, 0]];
    const faces = [[0, 3, 1], [1, 3, 2], [2, 3, 0], [0, 1, 2]];
    const pos: number[] = [];
    for (const f of faces) for (const i of f) pos.push(...v[i]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    this.batch = new Batch(g, new THREE.ShaderMaterial({
      name: 'creature-debris',
      uniforms: { uTime: this.time, uKeyDir: { value: light.keyDirection } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uKeyDir;
        attribute vec4 i0; // origin, birth
        attribute vec4 i1; // velocity, size
        attribute vec4 i2; // rgb, glow
        varying vec3 vC;
        vec3 spin(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
        void main() {
          float t = uTime - i0.w;
          float life = t / ${DEBRIS_LIFE.toFixed(2)};
          float size = i1.w * (life < 0.0 || life > 1.0 ? 0.0 : 1.0 - smoothstep(0.55, 1.0, life));
          float drag = (1.0 - exp(-t * 2.4)) / 2.4;
          vec3 c = i0.xyz + vec3(i1.x, 0.0, i1.z) * drag;
          float y = i0.y + i1.y * t - 210.0 * t * t;
          // Ground contact: reflect the arc with most of the energy lost.
          c.y = y > 1.0 ? y : 1.0 + abs(sin(t * 11.0 + i1.x)) * 3.0 * max(0.0, 0.75 - t);
          vec3 k = normalize(vec3(i1.z, 0.35 * i1.w, -i1.x) + 0.001);
          float a = t * (6.0 + fract(i1.x * 3.7) * 12.0) * (y > 1.0 ? 1.0 : 0.6) + i1.x;
          vec3 n = spin(normal, k, a);
          vC = i2.rgb * mix(0.35 + 0.95 * max(0.0, dot(n, uKeyDir)), 1.4, i2.w);
          vC = mix(vec3(1.0, 0.95, 0.9), vC, smoothstep(0.0, 0.07, t));
          gl_Position = projectionMatrix * viewMatrix * vec4(c + spin(position, k, a) * size, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main() {
          gl_FragColor = vec4(vC, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }), 12, capacity);
    this.batch.data.fill(-1e6);
  }
  get mesh(): THREE.Mesh {
    return this.batch.mesh;
  }
  /** Colour is linear. */
  spawn(
    x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number,
    r: number, g: number, b: number, glow: number
  ): void {
    const o = this.cursor * 12;
    this.cursor = (this.cursor + 1) % this.capacity;
    const d = this.batch.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = this.time.value;
    d[o + 4] = vx;
    d[o + 5] = vy;
    d[o + 6] = vz;
    d[o + 7] = size;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = glow;
    this.live = DEBRIS_LIFE;
    this.dirty = true;
  }
  update(dt: number): void {
    this.time.value += dt;
    this.live -= dt;
    if (this.dirty) this.batch.flush(this.capacity);
    this.dirty = false;
    this.batch.mesh.visible = this.live > 0;
  }
  dispose(): void {
    this.batch.dispose();
  }
}
