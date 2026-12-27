import type { Rig } from './kit';

/** Floats per bone: rotation xyz, offset xyz, scale xyz. */
const STRIDE = 9;

/**
 * One reusable pose per rig. Animators write joint values, `resolve` turns them into 3x4 matrices.
 * Rotation is roll (x), pitch (z, positive = nose up), yaw (y), in radians about the bone's rest pivot.
 */
export class Pose {
  readonly count: number;
  /** Horizontal drift per unit of height, in world space, and vertical scale. See `Creatures.stand`. */
  leanX = 0;
  leanZ = 0;
  squat = 1;
  private readonly joints: Float32Array;
  private readonly parents: Int16Array;
  private readonly pivots: Float32Array;

  constructor(rig: Rig) {
    this.count = rig.bones.length;
    this.joints = new Float32Array(this.count * STRIDE);
    this.parents = Int16Array.from(rig.bones, (b) => b.parent);
    this.pivots = Float32Array.from(rig.bones.flatMap((b) => [...b.pivot]));
  }

  reset(): void {
    const j = this.joints;
    j.fill(0);
    for (let i = 6; i < j.length; i += STRIDE) j[i] = j[i + 1] = j[i + 2] = 1;
  }

  /** Adds rotation. Missing bones (index -1) are ignored so animators can be shared between rigs. */
  turn(bone: number, roll: number, yaw: number, pitch: number): void {
    if (bone < 0) return;
    const o = bone * STRIDE;
    this.joints[o] += roll;
    this.joints[o + 1] += yaw;
    this.joints[o + 2] += pitch;
  }

  move(bone: number, x: number, y: number, z: number): void {
    if (bone < 0) return;
    const o = bone * STRIDE + 3;
    this.joints[o] += x;
    this.joints[o + 1] += y;
    this.joints[o + 2] += z;
  }

  size(bone: number, x: number, y: number, z: number): void {
    if (bone < 0) return;
    const o = bone * STRIDE + 6;
    this.joints[o] *= x;
    this.joints[o + 1] *= y;
    this.joints[o + 2] *= z;
  }

  /** Writes `count` 3x4 row-major matrices to `out` at `at`. Root = translate * yaw * scale. */
  resolve(out: Float32Array, at: number, x: number, y: number, z: number, yaw: number, scale: number): void {
    const j = this.joints;
    const pv = this.pivots;
    const cw = Math.cos(yaw) * scale;
    const sw = Math.sin(yaw) * scale;
    const up = scale * this.squat;
    const lx = this.leanX * up;
    const lz = this.leanZ * up;
    for (let b = 0; b < this.count; b++) {
      const o = b * STRIDE;
      const rx = j[o], ry = j[o + 1], rz = j[o + 2];
      const sx = j[o + 6], sy = j[o + 7], sz = j[o + 8];
      const cx = Math.cos(rx), snx = Math.sin(rx);
      const cy = Math.cos(ry), sny = Math.sin(ry);
      const cz = Math.cos(rz), snz = Math.sin(rz);
      // R = Ry * Rz * Rx
      const l00 = cy * cz * sx, l01 = (sny * snx - cy * snz * cx) * sy, l02 = (cy * snz * snx + sny * cx) * sz;
      const l10 = snz * sx, l11 = cz * cx * sy, l12 = -cz * snx * sz;
      const l20 = -sny * cz * sx, l21 = (sny * snz * cx + cy * snx) * sy, l22 = (cy * cx - sny * snz * snx) * sz;
      const px = pv[b * 3], py = pv[b * 3 + 1], pz = pv[b * 3 + 2];
      const tx = px + j[o + 3] - (l00 * px + l01 * py + l02 * pz);
      const ty = py + j[o + 4] - (l10 * px + l11 * py + l12 * pz);
      const tz = pz + j[o + 5] - (l20 * px + l21 * py + l22 * pz);
      let a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23;
      const parent = this.parents[b];
      if (parent < 0) {
        a00 = cw; a01 = lx; a02 = sw; a03 = x;
        a10 = 0; a11 = up; a12 = 0; a13 = y;
        a20 = -sw; a21 = lz; a22 = cw; a23 = z;
      } else {
        const p = at + parent * 12;
        a00 = out[p]; a01 = out[p + 1]; a02 = out[p + 2]; a03 = out[p + 3];
        a10 = out[p + 4]; a11 = out[p + 5]; a12 = out[p + 6]; a13 = out[p + 7];
        a20 = out[p + 8]; a21 = out[p + 9]; a22 = out[p + 10]; a23 = out[p + 11];
      }
      const q = at + b * 12;
      out[q] = a00 * l00 + a01 * l10 + a02 * l20;
      out[q + 1] = a00 * l01 + a01 * l11 + a02 * l21;
      out[q + 2] = a00 * l02 + a01 * l12 + a02 * l22;
      out[q + 3] = a00 * tx + a01 * ty + a02 * tz + a03;
      out[q + 4] = a10 * l00 + a11 * l10 + a12 * l20;
      out[q + 5] = a10 * l01 + a11 * l11 + a12 * l21;
      out[q + 6] = a10 * l02 + a11 * l12 + a12 * l22;
      out[q + 7] = a10 * tx + a11 * ty + a12 * tz + a13;
      out[q + 8] = a20 * l00 + a21 * l10 + a22 * l20;
      out[q + 9] = a20 * l01 + a21 * l11 + a22 * l21;
      out[q + 10] = a20 * l02 + a21 * l12 + a22 * l22;
      out[q + 11] = a20 * tx + a21 * ty + a22 * tz + a23;
    }
  }
}
