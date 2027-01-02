import type { ZoneSnap } from '@starbuds/shared';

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

/** How much of themselves the effects of one friend may show: less for every friend there is. Your own never pay this. */
export function modest(friends: number): number {
  return friends <= 0 ? 1 : Math.max(0.4, 0.82 - 0.14 * friends);
}

/** Anything see-through that would stand in front of the local hero thins out, 1 (clear of them) down to 0.25. */
export function overHero(distance: number, radius: number): number {
  const clear = (distance - radius * 0.6) / 50;
  return Math.max(0.25, Math.min(1, clear));
}

/** World units from a point to where a zone would hurt it; 0 inside. */
export function reach(z: Pick<ZoneSnap, 'kind' | 'x' | 'y' | 'radius' | 'angle' | 'length' | 'width'>, x: number, y: number): number {
  const dx = x - z.x;
  const dy = y - z.y;
  const d = Math.hypot(dx, dy);
  if (z.kind === 'warn-ring') return Math.max(0, d - z.radius, z.radius - z.width - d);
  if (z.kind === 'warn-cone') {
    const far = z.length || z.radius;
    const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - z.angle), Math.cos(Math.atan2(dy, dx) - z.angle)));
    const aside = Math.max(0, turn - z.width / 2);
    return Math.max(0, d - far, aside > Math.PI / 2 ? d : Math.sin(aside) * d);
  }
  if (z.length <= 0) return Math.max(0, d - z.radius);
  const along = Math.max(0, Math.min(z.length, dx * Math.cos(z.angle) + dy * Math.sin(z.angle)));
  return Math.max(0, Math.hypot(dx - Math.cos(z.angle) * along, dy - Math.sin(z.angle) * along) - z.width / 2);
}

/** Nobody can run further than this before a telegraph lands, so nothing within it is ever turned down. */
const NEAR = 100;
const FAR = 260;

/** How loudly to draw danger this far from the local hero: all of it nearby, a clear outline across the screen. */
export function concern(distance: number): number {
  const k = Math.max(0, Math.min(1, (distance - NEAR) / (FAR - NEAR)));
  return 1 - 0.6 * k;
}

/** Warnings near you that are still easy to tell apart. Up to here every one is drawn in full. */
const FEW = 2;
const MANY = 6;

/** How crowded the ground around the local heroes is with warnings: 0 for a few, 1 for a tangle. */
export function tangle(warnings: number): number {
  return Math.max(0, Math.min(1, (warnings - FEW) / (MANY - FEW)));
}

/** How far to quiet one warning, 0..1. Never one that would hit you where you stand, however crowded it gets. */
export function hush(distance: number, crowd: number): number {
  return crowd * Math.max(0, Math.min(1, (distance - 6) / 30));
}
