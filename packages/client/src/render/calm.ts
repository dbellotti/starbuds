/** Overlapping friendly effects a screen can hold before they start to hide the fight. */
const ROOM = 2;
const QUIETEST = 0.3;

/**
 * How strongly friendly effects are drawn, 1 down to `QUIETEST`. One big hit keeps all its weight; when a late build
 * throws a dozen at once they share it, so enemies and their telegraphs, which never fade, stay on top.
 */
export class Calm {
  level = 1;
  private load = 0;

  /** Call for each live friendly effect: its radius, and how far through its life it is (0..1). */
  weigh(radius: number, k: number): void {
    this.load += Math.min(1.6, radius / 80) * (1 - k);
  }

  /** Settles towards what this frame weighed. Quick to calm down, slower to come back, so it never flickers. */
  settle(dt: number): void {
    const want = Math.max(QUIETEST, Math.min(1, ROOM / Math.max(ROOM, this.load)));
    this.level += (want - this.level) * Math.min(1, dt * (want < this.level ? 14 : 2.5));
    this.load = 0;
  }

  reset(): void {
    this.level = 1;
    this.load = 0;
  }
}

/** Anything see-through that would stand in front of the local hero thins out, 1 (clear of them) down to 0.25. */
export function overHero(distance: number, radius: number): number {
  const clear = (distance - radius * 0.6) / 50;
  return Math.max(0.25, Math.min(1, clear));
}
