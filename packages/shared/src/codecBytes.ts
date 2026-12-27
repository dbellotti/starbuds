const LIMIT = 2 ** 29;

/** Scale, round and clamp so that every value and every difference fits in 32-bit integer maths. NaN becomes 0. */
export function quantise(value: number, scale: number): number {
  const v = Math.round(value * scale);
  if (v > -LIMIT && v < LIMIT) return v + 0; // + 0 turns -0 into 0
  return v >= LIMIT ? LIMIT : v <= -LIMIT ? -LIMIT : 0;
}

/** Like `quantise`, but anything above zero stays above zero (a sliver of health must not read as dead). */
export function quantiseUp(value: number, scale: number): number {
  return quantise(Math.ceil(value * scale - 1e-6), 1);
}

export class ByteWriter {
  private buf = new Uint8Array(4096);
  private pos = 0;

  reset(): void {
    this.pos = 0;
  }

  u8(value: number): void {
    if (this.pos >= this.buf.length) this.grow();
    this.buf[this.pos] = value;
    this.pos += 1;
  }

  /** Unsigned, up to 32 bits. */
  uint(value: number): void {
    let v = value >>> 0;
    while (v > 127) {
      this.u8((v & 127) | 128);
      v >>>= 7;
    }
    this.u8(v);
  }

  /** Signed, zigzag: small magnitudes are one byte. */
  int(value: number): void {
    this.uint((value << 1) ^ (value >> 31));
  }

  text(value: string): void {
    const s = value.slice(0, 255);
    this.uint(s.length);
    for (let i = 0; i < s.length; i += 1) this.uint(s.charCodeAt(i));
  }

  /** A copy, safe to keep. */
  finish(): Uint8Array<ArrayBuffer> {
    return this.buf.slice(0, this.pos);
  }

  private grow(): void {
    const next = new Uint8Array(this.buf.length * 2);
    next.set(this.buf);
    this.buf = next;
  }
}

/** Throws RangeError on truncated input. */
export class ByteReader {
  private pos = 0;

  constructor(private readonly buf: Uint8Array) {}

  get left(): number {
    return this.buf.length - this.pos;
  }

  u8(): number {
    if (this.pos >= this.buf.length) throw new RangeError('snapshot truncated');
    this.pos += 1;
    return this.buf[this.pos - 1];
  }

  uint(): number {
    let out = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.u8();
      out |= (b & 127) << shift;
      if (b < 128) return out >>> 0;
    }
    throw new RangeError('varint too long');
  }

  int(): number {
    const v = this.uint();
    return (v >>> 1) ^ -(v & 1);
  }

  /** A list length. Every element takes at least one byte, so a corrupt length cannot allocate much. */
  count(): number {
    const n = this.uint();
    if (n > this.left) throw new RangeError('bad count');
    return n;
  }

  text(): string {
    const n = this.count();
    let out = '';
    for (let i = 0; i < n; i += 1) out += String.fromCharCode(this.uint());
    return out;
  }
}
