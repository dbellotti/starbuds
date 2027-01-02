import type { ZoneSnap } from '@starbuds/shared';

import { concern, hush, reach, tangle } from './calm';
import { Shape } from './decals';
import { HOSTILE, HOSTILE_HOT, rgb, type Rgb } from './palette';
import { Mote } from './particles';
import { lightning, rand, share, trickle, veil, type Brush } from './stage';

const WHITE: Rgb = [1, 1, 1];
const VOID: Rgb = [0.03, 0.01, 0.06];
const ICE: Rgb = rgb(0xbfe6ff);
const EMBER: Rgb = rgb(0xff8a3d);
const FLAME_TIP: Rgb = rgb(0xffd36b);
const CLOUD: Rgb = rgb(0x5c6a94);
/** Pulls that hurt nobody by themselves are a dull bruise of the hostile colour. */
const BRUISE: Rgb = rgb(0xa32c62);

/** Ground that burns for as long as it is there: a dark, still pool under the flames. */
const POOLS: ReadonlySet<ZoneSnap['kind']> = new Set<ZoneSnap['kind']>(['fire', 'burning-row']);
/** What a hostile spill is made of. These look like what they are, never like a warning, so they are not magenta. */
const SPILLS: Partial<Record<ZoneSnap['kind'], Rgb>> = { poison: rgb(0xa9a034), spores: rgb(0xa9a034), 'feather-wall': rgb(0x54402f) };
const BUBBLE: Rgb = rgb(0xe0dc7c);
const PLUMES: readonly Rgb[] = [rgb(0xa9552f), rgb(0x7d3b26), rgb(0xe3cda2)];
const WARNINGS: ReadonlySet<ZoneSnap['kind']> = new Set<ZoneSnap['kind']>(['warn-circle', 'warn-line', 'warn-cone', 'warn-ring']);
const LINGERS: ReadonlySet<ZoneSnap['kind']> = new Set<ZoneSnap['kind']>(['gravity', 'cracked']);
const SHELTERS: ReadonlySet<ZoneSnap['kind']> = new Set<ZoneSnap['kind']>(['dome', 'time-bubble']);

/** Warnings this near to a local hero count towards the crowd. */
const CLOSE = 180;
/** Eased, so nothing flickers as warnings come and go. */
let crowd = 0;

export function drawZones(b: Brush, zones: ZoneSnap[], colorOf: (owner: number) => Rgb, heroes: ReadonlyArray<{ x: number; y: number }>): void {
  // Friendly first, so a telegraph is never buried under our own fireworks.
  for (const z of zones) {
    if (z.hostile) continue;
    // Shelter is an invitation, so a friend's is as clear as your own.
    const k = SHELTERS.has(z.kind) ? 1 : share(b, z.owner);
    veil(b, b.calm * k, b.calm * k, k);
    drawZone(b, z, colorOf(z.owner));
  }
  veil(b, 1);
  // What lingers goes under what is about to land, and what lands first goes on top.
  drawPools(b, zones);
  const hostile = zones.filter((z) => z.hostile && z.kind !== 'poison' && z.kind !== 'spores').sort((m, n) => n.life - n.t - (m.life - m.t));
  const nearest = (z: ZoneSnap): number => (heroes.length > 0 ? Math.min(...heroes.map((p) => reach(z, p.x, p.y))) : 0);
  const close = hostile.reduce((n, z) => n + (WARNINGS.has(z.kind) && nearest(z) < CLOSE ? 1 : 0), 0);
  crowd += (tangle(close) - crowd) * Math.min(1, b.dt * 8);
  for (let pass = 0; pass < 2; pass += 1) {
    for (const z of hostile) {
      if (LINGERS.has(z.kind) !== (pass === 0)) continue;
      const near = nearest(z);
      const quiet = WARNINGS.has(z.kind) ? hush(near, crowd) : 0;
      veil(b, concern(near) * (1 - 0.4 * quiet));
      drawZone(b, z, HOSTILE, quiet);
    }
  }
  veil(b, 1);
}

/** Every rim, then every surface, so areas that touch become one with one edge. */
function drawPools(b: Brush, zones: ZoneSnap[]): void {
  for (let pass = 0; pass < 2; pass += 1) {
    for (const z of zones) {
      const spill = SPILLS[z.kind];
      if (!z.hostile || !(spill || POOLS.has(z.kind))) continue;
      const alive = Math.min(1, z.t * 8, (z.life - z.t) * 4 + 0.05);
      const shape = spill ? Shape.spill : Shape.pool;
      const c = spill ?? HOSTILE;
      if (z.length > 0) {
        const x = z.x + Math.cos(z.angle) * z.length * 0.5;
        const y = z.y + Math.sin(z.angle) * z.length * 0.5;
        b.decals.add(shape, x, y, z.angle, z.length / 2 + 5, Math.max(8, z.width / 2) + 5, 0, c, alive, pass, 1);
      } else b.decals.round(shape, z.x, z.y, z.radius * Math.min(1, 0.6 + z.t * 3), c, alive, pass, 0, z.id * 0.37);
      if (pass === 1 && (z.kind === 'poison' || z.kind === 'spores')) bubbles(b, z, alive);
    }
  }
}

/** Slow bubbles that swell and pop, each in a new place. */
function bubbles(b: Brush, z: ZoneSnap, alive: number): void {
  const n = z.radius > 26 ? 4 : 2;
  for (let i = 0; i < n; i += 1) {
    const beat = b.time * 0.55 + z.id * 0.37 + i / n;
    const k = beat % 1;
    const a = Math.floor(beat) * 2.4 + i * 1.9 + z.id;
    const d = z.radius * (0.2 + 0.5 * ((i * 0.37 + Math.floor(beat) * 0.61) % 1));
    const size = (z.radius > 26 ? 5.4 : 3.8) * Math.sqrt(k) * alive;
    if (k < 0.92) b.shapes.orb.add(z.x + Math.cos(a) * d, 1, z.y + Math.sin(a) * d, a, size, size * 0.85, size, BUBBLE, 0.35);
  }
  // One thin curl of stench, so it reads as foul from across the screen.
  const k = (b.time * 0.4 + z.id * 0.29) % 1;
  const size = Math.min(8, z.radius * 0.24) * (0.6 + 0.6 * k);
  b.shapes.puff.add(z.x + Math.sin(k * 5 + z.id) * 5, 8 + k * 26, z.y, z.id, size, size, size, BUBBLE, 0.4, 0.26 * Math.sin(k * Math.PI) * alive);
}

/** `c` is magenta only for hostile zones; every kind can also belong to a player. */
function drawZone(b: Brush, z: ZoneSnap, c: Rgb, quiet = 0): void {
  const { shapes: s, decals, lights } = b;
  const t = z.life > 0 ? Math.min(1, z.t / z.life) : 1;
  const r = z.radius;
  const hot = z.hostile ? HOSTILE_HOT : WHITE;
  // Lasting areas ease in and out; nobody should wonder whether one is still live.
  const alive = Math.min(1, z.t * 8, (z.life - z.t) * 4 + 0.05);
  const dx = Math.cos(z.angle);
  const dy = Math.sin(z.angle);
  const midX = z.x + dx * z.length * 0.5;
  const midY = z.y + dy * z.length * 0.5;
  const alpha = z.hostile ? 1 : 0.6;

  switch (z.kind) {
    case 'warn-circle':
      decals.round(Shape.circle, z.x, z.y, r, c, alpha, t, 0, quiet);
      break;
    case 'warn-line':
      decals.add(Shape.line, midX, midY, z.angle, z.length / 2 + 5, z.width / 2 + 5, 0, c, alpha, t, 0, quiet);
      break;
    case 'warn-cone':
      decals.round(Shape.cone, z.x, z.y, z.length || r, c, alpha, t, z.width, quiet, 0, z.angle);
      break;
    case 'warn-ring':
      decals.round(Shape.band, z.x, z.y, r, c, alpha, t, z.width, quiet);
      break;

    case 'gravity':
      if (r > 200) {
        // An arena-wide pull hurts nobody by itself: show which way it drags and leave the floor to the real telegraphs.
        decals.round(Shape.swirl, z.x, z.y, r * alive, c, 0.17 * alive, 0, 0, z.id * 0.37, 0);
        for (let i = 0; i < 3; i += 1) {
          const k = (b.time * 0.55 + i / 3) % 1;
          decals.round(Shape.shock, z.x, z.y, r * (1 - k * 0.8), c, 0.4 * alive * Math.sin(k * Math.PI), 0, 4, i, 0.6);
        }
        inward(b, z, r, c, 60);
        break;
      }
      decals.round(Shape.blob, z.x, z.y, r * 0.95, VOID, 0.4 * alive);
      decals.round(Shape.swirl, z.x, z.y, r * alive, z.hostile ? BRUISE : c, (z.hostile ? 0.4 : 0.62) * alive, 0, 0, z.id * 0.37, z.hostile ? 0 : 0.3);
      s.orb.add(z.x, 15, z.y, b.time * 4, 7, 7, 7, hot, 1);
      s.ring.add(z.x, 15, z.y, b.time * 5, 14, 14, 14, c, 1, 0.9, 0.4, 0.9, 0.5);
      inward(b, z, r, c, 34);
      lights.add(z.x, z.y, r * 1.7, c, (z.hostile ? 0.2 : 0.8) * alive);
      break;
    case 'black-hole': {
      const core = Math.max(9, r * 0.17) * (0.6 + 0.4 * alive) * (t > 0.88 ? 1 - (t - 0.88) * 5 : 1);
      decals.round(Shape.blob, z.x, z.y, r, VOID, 0.78 * alive);
      decals.round(Shape.swirl, z.x, z.y, r, c, 0.75 * alive, 0, 0, 0.5, 0.45);
      s.orb.add(z.x, 26, z.y, b.time, core, core, core, VOID, 1);
      for (let i = 0; i < 3; i += 1) {
        const k = core * (1.5 + i * 0.5);
        s.ring.add(z.x, 26, z.y, b.time * (2.4 - i * 0.6) + i * 2, k, k, k, i === 0 ? hot : c, 1, 0.95, 0, 1.15 + i * 0.12, 0.35);
      }
      inward(b, z, r, c, 90);
      lights.add(z.x, z.y, r * 1.5, c, 0.7 * alive);
      break;
    }

    case 'dome':
    case 'time-bubble': {
      const time = z.kind === 'time-bubble';
      const k = r * (0.75 + 0.25 * alive);
      const tint = time && !z.hostile ? ICE : c;
      s.dome.add(z.x, 0, z.y, b.time * 0.25, k, k * 0.62, k, tint, 1, 0.2 * alive, 0, 0, 0.55);
      decals.round(Shape.dial, z.x, z.y, r, tint, 0.85 * alive, 1 - t, 4);
      s.ring.add(z.x, 3, z.y, b.time * 0.6, r, r, r, tint, 1, 0.75 * alive, 0, Math.PI / 2, 0.5);
      if (time) s.beam.add(z.x, 2, z.y, b.time * 2, r * 0.8, 2, 2, tint, 1, 0.7);
      for (let i = trickle(b, 14); i > 0; i -= 1) {
        const a = rand(0, 6.28);
        const d = r * Math.sqrt(Math.random()) * 0.9;
        b.particles.emit(Mote.spark, z.x + Math.cos(a) * d, 3, z.y + Math.sin(a) * d, 0, rand(14, 34), 0, tint, 1.9, 1.1, 0, 0.5);
      }
      lights.add(z.x, z.y, r * 1.25, tint, 0.5 * alive);
      break;
    }

    case 'cracked':
      if (z.length > 0) {
        const step = Math.max(12, z.width * 0.75);
        for (let d = step * 0.5; d < z.length; d += step) {
          decals.round(Shape.crack, z.x + dx * d, z.y + dy * d, step, c, 0.85 * alive, 0, 0, d * 0.13);
        }
        lights.add(midX, midY, z.length * 0.6, c, 0.5 * alive);
      } else {
        decals.round(Shape.crack, z.x, z.y, r, c, 0.85 * alive, 0, 0, z.id * 0.31);
        lights.add(z.x, z.y, r * 1.4, c, 0.6 * alive);
      }
      break;
    case 'fire': {
      const tint = z.hostile ? HOSTILE : EMBER;
      if (!z.hostile) decals.round(Shape.patch, z.x, z.y, r, tint, 0.6 * alive);
      flames(b, z.x, z.y, r * 0.75, Math.ceil(r / (z.hostile ? 14 : 7)), z.id, alive, tint);
      lights.add(z.x, z.y, r * 2.2, tint, (z.hostile ? 0.3 : 0.9 + 0.15 * Math.sin(b.time * 13)) * alive);
      break;
    }
    case 'burning-row': {
      const tint = z.hostile ? HOSTILE : EMBER;
      if (!z.hostile) decals.add(Shape.line, midX, midY, z.angle, z.length / 2 + 5, z.width / 2 + 5, 0, tint, 0.85 * alive, 1);
      const n = Math.min(18, Math.ceil(z.length / 26));
      for (let i = 0; i < n; i += 1) {
        const d = ((i + 0.5) / n) * z.length;
        flames(b, z.x + dx * d, z.y + dy * d, z.width * 0.3, z.hostile ? 1 : 2, z.id + i * 7, alive, tint);
        if (i % 3 === 1) lights.add(z.x + dx * d, z.y + dy * d, 70, tint, (z.hostile ? 0.3 : 0.8) * alive);
      }
      break;
    }

    // Friendly only: hostile ones are drawn by drawPools.
    case 'poison':
    case 'spores': {
      if (z.length > 0) decals.add(Shape.line, midX, midY, z.angle, z.length / 2 + 5, z.width / 2 + 5, 0, c, 0.6 * alive, 1);
      else decals.round(Shape.patch, z.x, z.y, r, c, 0.4 * alive);
      const puffs = Math.max(1, Math.min(5, Math.round(r / 14)));
      for (let i = 0; i < puffs; i += 1) {
        const a = i * 2.4 + z.id;
        const d = r * 0.55 * Math.sqrt((i + 0.5) / puffs);
        const beat = 0.75 + 0.25 * Math.sin(b.time * 1.8 + i * 2 + z.id);
        const k = Math.min(15, r * 0.36) * beat;
        s.puff.add(z.x + Math.cos(a) * d, 6 + beat * 6, z.y + Math.sin(a) * d, a, k, k * 0.8, k, c, 0.75, 0.42 * alive);
      }
      for (let i = trickle(b, 5); i > 0; i -= 1) {
        const a = rand(0, 6.28);
        b.particles.emit(Mote.spark, z.x + Math.cos(a) * r * 0.7, 4, z.y + Math.sin(a) * r * 0.7, 0, rand(18, 34), 0, c, 2, 0.9, 0, 0.6);
      }
      lights.add(z.x, z.y, r * 1.5, c, 0.45 * alive);
      break;
    }

    case 'feather-wall': {
      if (z.hostile) {
        // The hawk's own feathers, driven into the turned earth at every angle.
        const n = Math.min(26, Math.ceil(z.length / 12));
        for (let i = 0; i < n; i += 1) {
          const wild = Math.sin(i * 12.9 + z.id) * 43758.5;
          const k = wild - Math.floor(wild);
          const d = ((i + 0.5) / n) * z.length;
          const side = (k - 0.5) * z.width * 0.8;
          const tall = (15 + k * 8) * alive;
          s.blade.add(z.x + dx * d - dy * side, tall * 0.7, z.y + dy * d + dx * side, z.angle + k * 6.28, tall, 7, 14, PLUMES[i % 3], 0.12, 1, Math.PI / 2 - 0.25 - k * 0.5, 0.6);
        }
        break;
      }
      decals.add(Shape.line, midX, midY, z.angle, z.length / 2 + 5, Math.max(8, z.width / 2) + 5, 0, c, 0.8 * alive, 1);
      const n = Math.min(24, Math.ceil(z.length / 13));
      for (let i = 0; i < n; i += 1) {
        const d = ((i + 0.5) / n) * z.length;
        const sway = Math.sin(b.time * 6 + i) * 0.16;
        s.blade.add(z.x + dx * d, 14 * alive, z.y + dy * d, z.angle, 19 * alive, 12, 15, i % 2 ? c : hot, 1, 1, Math.PI / 2 + sway, 0.7);
      }
      break;
    }
    case 'beam': {
      const w = z.width * alive * (1 + Math.sin(b.time * 40) * 0.07);
      decals.add(Shape.line, midX, midY, z.angle, z.length / 2 + 5, z.width / 2 + 5, 0, c, 0.75 * alive, 1);
      s.beam.add(z.x, 16, z.y, z.angle, z.length, w * 1.1, w * 1.1, c, 1, 0.5, 0, b.time * 3, 0.4);
      s.beam.add(z.x, 16, z.y, z.angle, z.length, w * 0.5, w * 0.5, hot, 1, 1, 0, -b.time * 4);
      s.ring.add(z.x, 16, z.y, z.angle + Math.PI / 2, w, w, w, c, 1, 1, 0, 0, 0.4);
      for (let d = 40; d < z.length; d += 90) lights.add(z.x + dx * d, z.y + dy * d, 85, c, 0.9);
      for (let i = trickle(b, 70); i > 0; i -= 1) {
        const d = Math.random() * z.length;
        b.particles.emit(Mote.spark, z.x + dx * d, 16, z.y + dy * d, rand(-70, 70), rand(-10, 60), rand(-70, 70), c, 2.2, 0.35);
      }
      break;
    }

    case 'decoy': {
      const bob = Math.sin(b.time * 5 + z.id) * 2;
      const k = 0.55 * alive;
      s.puff.add(z.x, 14 + bob, z.y, 0.4, 8, 12, 8, c, 1, k);
      s.puff.add(z.x, 28 + bob, z.y, 0.4, 9, 9, 9, c, 1, k);
      for (let m = -1; m <= 1; m += 2) {
        s.streak.add(z.x + 5 * m, 32 + bob, z.y, m > 0 ? Math.PI : 0, 11, 6, 6, c, 1, k, -1.1);
        s.blade.add(z.x + 15 * m, 18 + bob, z.y, m > 0 ? 0 : Math.PI, 13, 9, 14, c, 1, 1, 0.5);
      }
      decals.round(Shape.dial, z.x, z.y, Math.max(16, Math.min(30, r)), c, 0.8 * alive, 1 - t, 3);
      lights.add(z.x, z.y, 60, c, 0.7 * alive);
      break;
    }
    case 'storm':
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * 6.283 + b.time * 0.7;
        s.puff.add(z.x + Math.cos(a) * 26, 82 + Math.sin(a * 2) * 4, z.y + Math.sin(a) * 15, a, 12, 7, 10, CLOUD, 0.5, 0.34 * alive);
      }
      decals.round(Shape.shock, z.x, z.y, r, c, 0.32 * alive, 0, 2.5, Math.floor(b.time * 3), 0.6);
      if (Math.sin(b.time * 23 + z.id) > 0.72) lightning(b, z.x - 24, 80, z.y, z.x + 22, 84, z.y + 6, c, 1.6, 0.9, z.id);
      break;
    case 'corpse-bomb': {
      const beat = 1 + 0.25 * Math.sin(b.time * (10 + t * 30));
      decals.round(Shape.circle, z.x, z.y, r, c, alpha, t);
      s.gem.add(z.x, 12, z.y, b.time * 5, 9 * beat, 10 * beat, 9 * beat, t > 0.7 ? hot : c, 1);
      lights.add(z.x, z.y, r * 1.2, c, 0.7);
      break;
    }
  }
}

function inward(b: Brush, z: ZoneSnap, r: number, c: Rgb, rate: number): void {
  for (let i = trickle(b, rate); i > 0; i -= 1) {
    const a = rand(0, 6.28);
    const d = r * rand(0.6, 1);
    const x = Math.cos(a);
    const y = Math.sin(a);
    const v = d * 2.1;
    b.particles.emit(Mote.spark, z.x + x * d, rand(3, 24), z.y + y * d, -x * v - y * v * 0.7, rand(0, 12), -y * v + x * v * 0.7, c, 2.2, 0.6, 0, 0.9);
  }
}

function flames(b: Brush, x: number, y: number, r: number, count: number, seed: number, alive: number, c: Rgb): void {
  const n = Math.min(count, 9);
  for (let i = 0; i < n; i += 1) {
    const a = i * 2.4 + seed;
    const d = r * Math.sqrt((i + 0.3) / n);
    const lick = 0.75 + 0.35 * Math.sin(b.time * 11 + i * 2.3 + seed);
    const k = (9 + ((i * 5) % 6)) * alive;
    const fx = x + Math.cos(a) * d;
    const fy = y + Math.sin(a) * d;
    b.shapes.flame.add(fx, 0, fy, a, k, k * 1.25 * lick, k, c, 1, 0.85);
    b.shapes.flame.add(fx, 0, fy + 1.5, a + 1, k * 0.55, k * 0.75 * lick, k * 0.55, FLAME_TIP, 1, 1);
  }
}
