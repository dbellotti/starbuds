import { TICK_DT } from '@starbuds/shared';

import type { Zone } from './types';
import type { World } from './world';

type Spawn = Pick<Zone, 'kind' | 'hostile' | 'x' | 'y' | 'life'> & Partial<Zone>;

/** Damage, healing and pulls all live in the zone's callbacks, supplied by whoever spawns it. */
export function spawnZone(w: World, spec: Spawn): Zone {
  const z: Zone = {
    owner: 0, radius: 0, angle: 0, length: 0, width: 0, t: 0, dead: false, nextTick: spec.tickEvery ?? 0,
    ...spec, id: w.id()
  };
  w.zones.push(z);
  return z;
}

export function stepZones(w: World): void {
  const count = w.zones.length;
  for (let i = 0; i < count; i += 1) {
    const z = w.zones[i];
    if (z.dead) continue;
    z.t += TICK_DT;
    z.onStep?.(w, z);
    while (z.tickEvery && z.onTick && z.t >= z.nextTick && !z.dead) {
      z.nextTick += z.tickEvery;
      z.onTick(w, z);
    }
    if (z.t >= z.life && !z.dead) {
      z.dead = true;
      z.onEnd?.(w, z);
    }
  }
}

/** Is the point inside the zone's shape? Works for every ZoneKind. */
export function inZone(z: Zone, x: number, y: number, pad = 0): boolean {
  const dx = x - z.x;
  const dy = y - z.y;
  if (z.length > 0) {
    const along = dx * Math.cos(z.angle) + dy * Math.sin(z.angle);
    const across = Math.abs(-dx * Math.sin(z.angle) + dy * Math.cos(z.angle));
    if (z.kind === 'warn-cone') {
      const d = Math.hypot(dx, dy);
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - z.angle), Math.cos(Math.atan2(dy, dx) - z.angle)));
      return d <= z.length + pad && off <= z.width / 2 + pad / Math.max(1, d);
    }
    return along >= -pad && along <= z.length + pad && across <= z.width / 2 + pad;
  }
  const d = Math.hypot(dx, dy);
  // Rings are safe in the middle: `width` is the band thickness, measured inwards from radius.
  if (z.kind === 'warn-ring') return d <= z.radius + pad && d >= z.radius - z.width - pad;
  return d <= z.radius + pad;
}
