import { emptyInput } from '@starbuds/shared';
import type { PlayerInput } from '@starbuds/shared';

const MAX_QUEUED = 10;
/** Half a second without news: stop walking. */
const STALE_TICKS = 15;
/** Trim latency only when the queue has held spare inputs for this long. */
const TRIM_TICKS = 30;

/** Adds buttons from a skipped input so that a quick tap is never lost. */
function fold(skipped: PlayerInput, next: PlayerInput): PlayerInput {
  return {
    ...next, primary: next.primary || skipped.primary, secondary: next.secondary || skipped.secondary,
    dash: next.dash || skipped.dash, ultimate: next.ultimate || skipped.ultimate
  };
}

/**
 * One input per tick, in order, exactly as the client predicted them. Network jitter makes them arrive in clumps;
 * the queue absorbs that and then slowly gives the added latency back.
 */
export class InputQueue {
  private items: PlayerInput[] = [];
  private current: PlayerInput = emptyInput();
  private lastSeq = -1;
  private starved = 0;
  private sinceEmpty = 0;

  push(input: PlayerInput): void {
    if (input.seq <= this.lastSeq) return;
    this.lastSeq = input.seq;
    this.items.push(input);
    while (this.items.length > MAX_QUEUED) this.skip();
  }

  next(): PlayerInput {
    if (this.items.length === 0) {
      this.sinceEmpty = 0;
      this.starved += 1;
      if (this.starved === STALE_TICKS) this.current = { ...emptyInput(), seq: this.current.seq, ax: this.current.ax, ay: this.current.ay };
      return this.current;
    }
    this.starved = 0;
    this.sinceEmpty = this.items.length > 1 ? this.sinceEmpty + 1 : 0;
    if (this.sinceEmpty > TRIM_TICKS) {
      this.skip();
      this.sinceEmpty = 0;
    }
    this.current = this.items.shift() ?? this.current;
    return this.current;
  }

  /** New connection or new run: sequence numbers start over. */
  reset(): void {
    this.items = [];
    this.current = emptyInput();
    this.lastSeq = -1;
    this.starved = 0;
    this.sinceEmpty = 0;
  }

  private skip(): void {
    const first = this.items.shift();
    if (first) this.items[0] = fold(first, this.items[0]);
  }
}
