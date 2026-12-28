import * as THREE from 'three';

import type { Rgb } from './palette';

const STRIDE = 16;

/** Interleaved instance buffer behind one draw call. Refilled every frame; never allocates after construction. */
export class Instances {
  readonly mesh: THREE.Mesh;
  readonly data: Float32Array;
  count = 0;
  readonly triangles: number;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly geometry = new THREE.InstancedBufferGeometry();

  constructor(shape: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number, order = 0, parts = 4) {
    this.data = new Float32Array(capacity * parts * 4);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, parts * 4, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.index = shape.index;
    for (const name of Object.keys(shape.attributes)) this.geometry.setAttribute(name, shape.attributes[name]);
    for (let i = 0; i < parts; i += 1) this.geometry.setAttribute(`i${i}`, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    this.geometry.instanceCount = 0;
    this.triangles = (shape.index ? shape.index.count : shape.attributes.position.count) / 3;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** Uploads the first `count` instances. */
  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) this.upload(0, this.count);
  }

  upload(first: number, count: number): void {
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(first * this.buffer.stride, count * this.buffer.stride);
    this.buffer.needsUpdate = true;
  }

  show(count: number): void {
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** Instanced faceted mesh. See POOL_VERTEX for the layout. */
export class Pool extends Instances {
  /** Multiplies the alpha of what is added next. See-through pools only: solid ones would just go dark. */
  fade = 1;

  add(
    x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, c: Rgb, glow = 0, alpha = 1,
    pitch = 0, roll = 0, additive = 0, own = 0
  ): void {
    if (this.count >= this.capacity) return;
    const d = this.data;
    const o = this.count * STRIDE;
    this.count += 1;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = yaw;
    d[o + 4] = sx;
    d[o + 5] = sy;
    d[o + 6] = sz;
    d[o + 7] = pitch;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = alpha * this.fade;
    d[o + 12] = glow;
    d[o + 13] = roll;
    d[o + 14] = additive;
    d[o + 15] = own;
  }
}
