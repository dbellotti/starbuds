import { Biquad, TAU, clamp, db } from './core';

/** Eight-line feedback delay network: dense, smooth, cheap. Reads `input`, adds to L/R. */
export class Plate {
  private readonly lines: Float32Array[];
  private readonly pos = new Int32Array(8);
  private readonly gains = new Float64Array(8);
  private readonly lp = new Float64Array(8);
  private readonly pre: Float32Array;
  private prePos = 0;
  private readonly diffusers: Array<{ buf: Float32Array; pos: number }>;
  private readonly damp: number;
  private readonly lowCut: Biquad;

  constructor(sr: number, t60: number, dampHz: number, preDelay = 0.018, size = 1) {
    const lengths = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617, 0.0677, 0.0791].map((s) => Math.floor(s * size * sr) | 1);
    this.lines = lengths.map((n) => new Float32Array(n));
    lengths.forEach((n, i) => { this.gains[i] = 10 ** (-3 * n / (t60 * sr)); });
    this.damp = 1 - Math.exp(-TAU * dampHz / sr);
    this.pre = new Float32Array(Math.max(1, Math.floor(preDelay * sr)));
    this.diffusers = [0.0047, 0.0073, 0.0101, 0.0131].map((s) => ({ buf: new Float32Array(Math.floor(s * sr) | 1), pos: 0 }));
    this.lowCut = new Biquad('high', 170, 0.7, sr);
  }

  process(input: Float32Array, left: Float32Array, right: Float32Array, n: number, wet: number): void {
    const { lines, pos, gains, lp, pre, diffusers, damp } = this;
    const s = new Float64Array(8);
    for (let i = 0; i < n; i++) {
      let x = pre[this.prePos];
      pre[this.prePos] = this.lowCut.tick(input[i]) + 1e-20;
      if (++this.prePos >= pre.length) this.prePos = 0;
      for (const d of diffusers) {
        const y = d.buf[d.pos];
        const v = x + y * 0.62;
        d.buf[d.pos] = v;
        x = y - v * 0.62;
        if (++d.pos >= d.buf.length) d.pos = 0;
      }
      for (let k = 0; k < 8; k++) {
        lp[k] += damp * (lines[k][pos[k]] * gains[k] - lp[k]);
        s[k] = lp[k];
      }
      left[i] += wet * (s[0] - s[2] + s[4] - s[6]) * 0.7;
      right[i] += wet * (s[1] - s[3] + s[5] - s[7]) * 0.7;
      for (let step = 1; step < 8; step <<= 1) {
        for (let k = 0; k < 8; k++) {
          if (k & step) continue;
          const a = s[k];
          const b = s[k + step];
          s[k] = a + b;
          s[k + step] = a - b;
        }
      }
      for (let k = 0; k < 8; k++) {
        lines[k][pos[k]] = s[k] * 0.35355339 + (k & 1 ? -x : x) * 0.5;
        if (++pos[k] >= lines[k].length) pos[k] = 0;
      }
    }
  }
}

/** Dispersive all-pass chain: the chirpy "boing" of a spring tank. */
export class Spring {
  private readonly x1: Float64Array;
  private readonly line: Float32Array;
  private pos = 0;
  private back = 0;

  constructor(sr: number, private readonly stages = 28, private readonly a = 0.62) {
    this.x1 = new Float64Array(stages);
    this.line = new Float32Array(Math.floor(0.043 * sr));
  }

  process(buf: Float32Array, n: number): void {
    const { x1, line, a, stages } = this;
    for (let i = 0; i < n; i++) {
      let x = buf[i] + this.back * 0.5 + 1e-20;
      for (let k = 0; k < stages; k++) {
        const y = x1[k] - a * x;
        x1[k] = x + a * y;
        x = y;
      }
      const delayed = line[this.pos];
      line[this.pos] = x;
      if (++this.pos >= line.length) this.pos = 0;
      this.back += 0.35 * (delayed - this.back);
      buf[i] = buf[i] * 0.4 + x * 0.6;
    }
  }
}

/** Stereo ensemble. `cycles` LFO turns per `period` samples, so a loop ends where it began. */
export class Ensemble {
  private readonly line = new Float32Array(4096);
  private pos = 0;
  private readonly w: number;

  constructor(private readonly sr: number, private readonly depthMs: number, period: number, rateHz: number) {
    this.w = TAU * Math.max(1, Math.round(rateHz * period / sr)) / period;
  }

  process(input: Float32Array, left: Float32Array, right: Float32Array, n: number, gain: number, mix: number, frame: number): void {
    const { line, sr, depthMs, w } = this;
    const depth = depthMs * sr / 1000;
    const centre = depth + 0.006 * sr;
    for (let i = 0; i < n; i++) {
      line[this.pos & 4095] = input[i];
      const a = w * (frame + i);
      const l = this.read(centre + depth * Math.sin(a));
      const r = this.read(centre + depth * Math.sin(a + 2.1));
      left[i] += gain * (input[i] * (1 - mix * 0.5) + l * mix);
      right[i] += gain * (input[i] * (1 - mix * 0.5) + r * mix);
      this.pos++;
    }
  }

  private read(delay: number): number {
    const at = this.pos - delay;
    const k = Math.floor(at);
    const f = at - k;
    return this.line[k & 4095] * (1 - f) + this.line[(k + 1) & 4095] * f;
  }
}

/** Tempo-synced ping-pong echo, darker on each repeat. */
export class Echo {
  private readonly l: Float32Array;
  private readonly r: Float32Array;
  private pos = 0;
  private lpL = 0;
  private lpR = 0;

  constructor(frames: number, private readonly feedback: number) {
    this.l = new Float32Array(frames);
    this.r = new Float32Array(frames);
  }

  process(input: Float32Array, left: Float32Array, right: Float32Array, n: number, wet: number): void {
    const { l, r, feedback } = this;
    for (let i = 0; i < n; i++) {
      const a = l[this.pos];
      const b = r[this.pos];
      this.lpL += 0.4 * (a - this.lpL);
      this.lpR += 0.4 * (b - this.lpR);
      l[this.pos] = input[i] + this.lpR * feedback + 1e-20;
      r[this.pos] = this.lpL * feedback + 1e-20;
      if (++this.pos >= l.length) this.pos = 0;
      left[i] += a * wet;
      right[i] += b * wet;
    }
  }
}

/** Gentle tape: soft saturation with unity gain for quiet signals. */
export function tape(buf: Float32Array, n: number, amount: number): void {
  const k = 1 + amount * 2;
  for (let i = 0; i < n; i++) buf[i] = Math.tanh(buf[i] * k) / k;
}

/**
 * Masters several stems as if they were one mix: the glue compressor and limiter listen to the sum and
 * apply the same gain to every stem, so any combination of layers stays under the ceiling.
 */
export class LinkedMaster {
  private env = 0;
  private gain = 1;
  private readonly look: number;
  private readonly delays: Float32Array[];
  private pos = 0;
  private readonly peaks: Float32Array;
  private readonly attack: number;
  private readonly release: number;
  private readonly limitRelease: number;
  private readonly ceiling = db(-2);
  private hold = 1;

  constructor(sr: number, private readonly stems: number, private readonly makeup: number, private readonly threshold = -19, private readonly ratio = 2) {
    this.look = Math.floor(0.005 * sr);
    this.delays = Array.from({ length: stems * 2 }, () => new Float32Array(this.look));
    this.peaks = new Float32Array(this.look).fill(1);
    this.attack = 1 - Math.exp(-1 / (0.025 * sr));
    this.release = 1 - Math.exp(-1 / (0.22 * sr));
    this.limitRelease = 1 - Math.exp(-1 / (0.09 * sr));
  }

  /** `channels` is [stem0 L, stem0 R, stem1 L, ...], processed in place with 5 ms of latency. */
  process(channels: Float32Array[], n: number): void {
    const { look, delays, peaks, stems } = this;
    const slope = 1 - 1 / this.ratio;
    let comp = 1;
    let lastL = 0;
    let lastR = 0;
    for (let i = 0; i < n; i++) {
      let l = 0;
      let r = 0;
      for (let s = 0; s < stems; s++) {
        l += channels[s * 2][i];
        r += channels[s * 2 + 1][i];
      }
      const power = (l * l + r * r) * 0.5;
      this.env += (power > this.env ? this.attack : this.release) * (power - this.env);
      if ((i & 7) === 0) {
        const over = 10 * Math.log10(this.env + 1e-12) - this.threshold;
        comp = over > 0 ? 10 ** (-over * slope / 20) : 1;
      }
      const g = comp * this.makeup;
      // Mid-sample estimate catches most inter-sample overs without full oversampling.
      const peak = Math.max(Math.abs(l), Math.abs(r), Math.abs(l + lastL) * 0.62, Math.abs(r + lastR) * 0.62) * g;
      lastL = l;
      lastR = r;
      const need = peak > this.ceiling ? this.ceiling / peak : 1;
      peaks[this.pos] = need;
      if (need <= this.hold) this.hold = need;
      else if (this.hold < 1 && (i & 3) === 0) {
        let min = 1;
        for (let k = 0; k < look; k++) if (peaks[k] < min) min = peaks[k];
        this.hold = min;
      }
      // Reach the needed gain within the look-ahead, recover slowly.
      if (this.hold < this.gain) this.gain += (this.hold - this.gain) * (6 / look);
      else this.gain += (this.hold - this.gain) * this.limitRelease;
      const out = Math.min(1, this.gain);
      for (let c = 0; c < channels.length; c++) {
        const delay = delays[c];
        const x = delay[this.pos];
        delay[this.pos] = channels[c][i] * g;
        channels[c][i] = x * out;
      }
      if (++this.pos >= look) this.pos = 0;
    }
  }
}

/** K-weighted integrated loudness (ITU-R BS.1770, with gating). */
export function loudness(left: Float32Array, right: Float32Array, sr: number): number {
  const weigh = (x: Float32Array): Float32Array => {
    const y = Float32Array.from(x);
    new Biquad('highshelf', 1500, 0.7071, sr, 4).process(y);
    new Biquad('high', 38, 0.5, sr).process(y);
    return y;
  };
  const l = weigh(left);
  const r = weigh(right);
  const size = Math.floor(sr * 0.4);
  const hop = Math.floor(size / 4);
  const blocks: number[] = [];
  for (let at = 0; at + size <= l.length; at += hop) {
    let power = 0;
    for (let i = at; i < at + size; i++) power += l[i] * l[i] + r[i] * r[i];
    blocks.push(power / size);
  }
  const lufs = (p: number): number => -0.691 + 10 * Math.log10(p + 1e-12);
  const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  const audible = blocks.filter((p) => lufs(p) > -70);
  const gate = lufs(mean(audible)) - 10;
  return clamp(lufs(mean(audible.filter((p) => lufs(p) > gate))), -99, 20);
}
