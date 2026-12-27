import { SNAPSHOT_EVERY, TICK_RATE, clamp } from '@starbuds/shared';

export const TICK_MS = 1000 / TICK_RATE;

const WINDOW = 45; // about three seconds of snapshots
const MIN_DELAY = 85;
const MAX_DELAY = 260;

/**
 * Turns snapshot arrival times into a smooth estimate of the server's clock, and decides how far in the past
 * other creatures must be drawn so that there is nearly always a newer snapshot to glide towards.
 */
export class ServerClock {
  /** Tick now being displayed for remote things. Moves smoothly and only forwards. */
  renderTick = -1;
  /** Milliseconds behind the newest snapshot. */
  delayMs = 110;
  private offsets: number[] = [];
  private best = 0;
  private lastMs = 0;

  reset(): void {
    this.offsets = [];
    this.renderTick = -1;
  }

  arrived(tick: number, nowMs: number): void {
    this.offsets.push(nowMs - tick * TICK_MS);
    if (this.offsets.length > WINDOW) this.offsets.shift();
    const sorted = [...this.offsets].sort((a, b) => a - b);
    this.best = sorted[0];
    // Ignore the worst few: one bad packet should cost one hitch, not three seconds of extra lag.
    const jitter = sorted[Math.floor((sorted.length - 1) * 0.92)] - this.best;
    const want = clamp(SNAPSHOT_EVERY * TICK_MS + 12 + jitter, MIN_DELAY, MAX_DELAY);
    this.delayMs += (want - this.delayMs) * (want > this.delayMs ? 0.3 : 0.03);
  }

  /** The server tick whose snapshot would be arriving right now on a perfect network. */
  present(nowMs: number): number {
    return (nowMs - this.best) / TICK_MS;
  }

  advance(nowMs: number): number {
    const target = this.present(nowMs) - this.delayMs / TICK_MS;
    const dt = clamp(nowMs - this.lastMs, 0, 1000) / TICK_MS;
    this.lastMs = nowMs;
    const error = target - (this.renderTick + dt);
    if (this.renderTick < 0 || Math.abs(error) > 12) this.renderTick = Math.max(0, target);
    // Slew by at most 12%: invisible, and it never runs backwards.
    else this.renderTick += dt + clamp(error * 0.08, -0.12 * dt, 0.12 * dt);
    return this.renderTick;
  }
}
