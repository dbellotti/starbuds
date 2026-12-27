/**
 * Compact storage for rendered stems: mid as 16-bit, side as 8-bit with a scale per block. 25% smaller than
 * 16-bit stereo, and the coarser part is the quiet one. Decoding is a multiply and two adds per frame.
 */
export interface StemChunk {
  mid: Int16Array;
  side: Int8Array;
  scale: Float32Array;
}

const BLOCK = 64;

export function encodeStem(left: Float32Array, right: Float32Array, n: number): StemChunk {
  const mid = new Int16Array(n);
  const side = new Int8Array(n);
  const scale = new Float32Array(Math.ceil(n / BLOCK));
  for (let b = 0; b < scale.length; b++) {
    const from = b * BLOCK;
    const to = Math.min(n, from + BLOCK);
    let peak = 0;
    for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(left[i] - right[i]) * 0.5);
    scale[b] = peak / 127;
    const inverse = peak > 1e-7 ? 127 / peak : 0;
    for (let i = from; i < to; i++) {
      mid[i] = Math.max(-32768, Math.min(32767, Math.round((left[i] + right[i]) * 16383.5)));
      side[i] = Math.round((left[i] - right[i]) * 0.5 * inverse);
    }
  }
  return { mid, side, scale };
}

export function decodeStem(chunk: StemChunk, from: number, n: number, left: Float32Array, right: Float32Array): void {
  const { mid, side, scale } = chunk;
  const k = 1 / 32767;
  for (let i = 0; i < n; i++) {
    const at = from + i;
    const m = mid[at] * k;
    const s = side[at] * scale[at >> 6];
    left[i] = m + s;
    right[i] = m - s;
  }
}

export const stemBytes = (chunk: StemChunk): number => chunk.mid.byteLength + chunk.side.byteLength + chunk.scale.byteLength;
