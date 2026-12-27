import { TILE_SIZE, blocksWalk, type LevelData } from '@starbuds/shared';

const UNREACHED = 0xffff;
const STRAIGHT = 10;
const DIAGONAL = 14;
/** Extra cost of hugging a wall, so crowds and wide bodies flow through the middle of gaps. */
const WALL_PENALTY = 5;
const BUCKETS = 32;

const NX = [1, -1, 0, 0, 1, 1, -1, -1];
const NY = [0, 0, 1, -1, 1, -1, 1, -1];

/** Travel cost to the nearest source for every walkable tile (Dial's algorithm: small integer costs, no heap). */
export class FlowField {
  readonly width: number;
  readonly height: number;
  readonly solid: Uint8Array;
  private readonly cost: Uint16Array;
  private readonly tight: Uint8Array;
  private readonly buckets: number[][] = Array.from({ length: BUCKETS }, () => []);

  constructor(level: LevelData) {
    this.width = level.width;
    this.height = level.height;
    const n = level.width * level.height;
    this.solid = new Uint8Array(n);
    this.tight = new Uint8Array(n);
    this.cost = new Uint16Array(n).fill(UNREACHED);
    for (let i = 0; i < n; i += 1) this.solid[i] = blocksWalk(level.tiles[i]) ? 1 : 0;
    for (let y = 0; y < level.height; y += 1) {
      for (let x = 0; x < level.width; x += 1) {
        for (let k = 0; k < 8; k += 1) if (this.solidTile(x + NX[k], y + NY[k])) this.tight[y * level.width + x] = 1;
      }
    }
  }

  solidTile(tx: number, ty: number): boolean {
    return tx < 0 || ty < 0 || tx >= this.width || ty >= this.height || this.solid[ty * this.width + tx] === 1;
  }

  /** `maxCost` is in tenths of a tile. */
  compute(sources: ReadonlyArray<{ x: number; y: number }>, maxCost = 60000): void {
    const { cost, solid, tight, width, buckets } = this;
    cost.fill(UNREACHED);
    let pending = 0;
    for (const s of sources) {
      const tx = Math.floor(s.x / TILE_SIZE);
      const ty = Math.floor(s.y / TILE_SIZE);
      if (this.solidTile(tx, ty)) continue;
      cost[ty * width + tx] = 0;
      buckets[0].push(ty * width + tx);
      pending += 1;
    }
    for (let c = 0; pending > 0; c += 1) {
      const bucket = buckets[c % BUCKETS];
      for (let b = 0; b < bucket.length; b += 1) {
        const i = bucket[b];
        pending -= 1;
        if (cost[i] !== c || c > maxCost) continue;
        const x = i % width;
        const y = (i - x) / width;
        for (let k = 0; k < 8; k += 1) {
          const nx = x + NX[k];
          const ny = y + NY[k];
          if (this.solidTile(nx, ny)) continue;
          const j = ny * width + nx;
          if (cost[j] <= c) continue;
          if (k > 3 && (solid[y * width + nx] || solid[ny * width + x])) continue;
          const next = c + (k > 3 ? DIAGONAL : STRAIGHT) + (tight[j] ? WALL_PENALTY : 0);
          if (next < cost[j]) {
            cost[j] = next;
            buckets[next % BUCKETS].push(j);
            pending += 1;
          }
        }
      }
      bucket.length = 0;
    }
  }

  /** Path length to the nearest source in world units; Infinity when unreachable. */
  distance(x: number, y: number): number {
    const tx = Math.floor(x / TILE_SIZE);
    const ty = Math.floor(y / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return Infinity;
    const c = this.cost[ty * this.width + tx];
    return c === UNREACHED ? Infinity : (c / STRAIGHT) * TILE_SIZE;
  }

  /** Writes a unit direction downhill into `out`. False when at the source or lost. */
  direction(x: number, y: number, out: { x: number; y: number }): boolean {
    const tx = Math.floor(x / TILE_SIZE);
    const ty = Math.floor(y / TILE_SIZE);
    if (this.solidTile(tx, ty)) return false;
    const { cost, solid, width } = this;
    let best = cost[ty * width + tx];
    if (best === 0 || best === UNREACHED) return false;
    let bx = tx;
    let by = ty;
    for (let k = 0; k < 8; k += 1) {
      const nx = tx + NX[k];
      const ny = ty + NY[k];
      if (this.solidTile(nx, ny)) continue;
      if (k > 3 && (solid[ty * width + nx] || solid[ny * width + tx])) continue;
      const c = cost[ny * width + nx];
      if (c < best) {
        best = c;
        bx = nx;
        by = ny;
      }
    }
    // Aim for tile centres: a wide body threads one-tile gaps without snagging corners.
    const dx = (bx + 0.5) * TILE_SIZE - x;
    const dy = (by + 0.5) * TILE_SIZE - y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return false;
    out.x = dx / d;
    out.y = dy / d;
    return true;
  }

  private solidAt(x: number, y: number): boolean {
    return this.solidTile(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
  }

  /** Can a body of half-width `r` go straight from a to b? */
  clearLine(ax: number, ay: number, bx: number, by: number, r: number): boolean {
    const d = Math.hypot(bx - ax, by - ay);
    return d < 1 || this.clearRun(ax, ay, Math.atan2(by - ay, bx - ax), d, r) >= d - 0.5;
  }

  /** How far a body of half-width `r` can travel along `angle` before a wall, up to `max`. */
  clearRun(x: number, y: number, angle: number, max: number, r: number): number {
    const cx = Math.cos(angle);
    const cy = Math.sin(angle);
    const ox = -cy * r;
    const oy = cx * r;
    for (let d = 0; d < max; d += 8) {
      const px = x + cx * d;
      const py = y + cy * d;
      if (this.solidAt(px + ox, py + oy) || this.solidAt(px - ox, py - oy)) return Math.max(0, d - 8);
    }
    return max;
  }
}
