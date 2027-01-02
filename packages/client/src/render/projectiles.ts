import type { ProjectileSnap } from '@starbuds/shared';

import { Shape } from './decals';
import { GOLD, HOSTILE, HOSTILE_HOT, WARM, type Rgb } from './palette';
import { Mote } from './particles';
import { rand, share, trickle, veil, type Brush } from './stage';

const SLOTS = 1024;
const SHELL: Rgb = [1, 0.93, 0.8];
const WHITE: Rgb = [1, 1, 1];
const DARK: Rgb = [0.04, 0.02, 0.06];
const STRAWISH: Rgb = [1, 0.62, 0.5];
const FLIGHT = 14;
const LIE_DOWN = -Math.PI / 2;

/** Remembers when each projectile appeared, so trails grow out of the muzzle instead of through the shooter. */
class Births {
  private readonly ids = new Int32Array(SLOTS).fill(-1);
  private readonly at = new Float32Array(SLOTS);

  age(id: number, now: number): number {
    const slot = id & (SLOTS - 1);
    if (this.ids[slot] !== id) {
      this.ids[slot] = id;
      this.at[slot] = now;
    }
    return now - this.at[slot];
  }
}

export class ProjectileArt {
  private readonly births = new Births();

  draw(b: Brush, list: ProjectileSnap[], colorOf: (owner: number) => Rgb): void {
    for (const p of list) {
      if (p.hostile) continue;
      const k = share(b, p.owner);
      veil(b, b.calm * k, b.calm * k, k);
      this.one(b, p, colorOf(p.owner));
    }
    veil(b, 1);
    for (const p of list) if (p.hostile) this.one(b, p, HOSTILE);
  }

  private trail(b: Brush, p: ProjectileSnap, c: Rgb, yaw: number, speed: number, length: number, width: number, alpha: number): void {
    const l = Math.min(length, speed * this.births.age(p.id, b.time) * 0.9);
    if (l > 4) b.shapes.streak.add(p.x, FLIGHT + p.z, p.y, yaw, l, width, width, c, 1, alpha, 0, 0, 0.75);
  }

  private sparks(b: Brush, p: ProjectileSnap, c: Rgb, rate: number, size: number): void {
    const r = p.radius * 0.6;
    for (let i = trickle(b, rate); i > 0; i -= 1) {
      b.particles.emit(Mote.spark, p.x + rand(-r, r), FLIGHT + p.z + rand(-3, 3), p.y + rand(-r, r), p.vx * 0.1 + rand(-14, 14), rand(0, 22), p.vy * 0.1 + rand(-14, 14), c, size, rand(0.25, 0.5));
    }
  }

  /** Everything airborne is pinned to the ground by a blob; hostile ones get a faint glow, never bright enough to pass for a warning. */
  private ground(b: Brush, p: ProjectileSnap, size: number): void {
    b.decals.round(Shape.blob, p.x, p.y, size, DARK, 0.42 / (1 + p.z * 0.006));
    if (p.hostile) b.lights.add(p.x, p.y, size * 2.4, HOSTILE, 0.5);
  }

  private one(b: Brush, p: ProjectileSnap, c: Rgb): void {
    const { shapes: s, decals, lights } = b;
    const r = p.radius;
    const speed = Math.hypot(p.vx, p.vy);
    const yaw = speed > 1 ? Math.atan2(p.vy, p.vx) : 0;
    const y = FLIGHT + p.z;
    const spin = b.time * 9 + p.id;

    switch (p.kind) {
      case 'bolt':
      case 'chick-bolt': {
        const k = p.kind === 'bolt' ? 1 : 0.7;
        s.gem.add(p.x, y, p.y, yaw, 7.5 * k, 9.5 * k, 7.5 * k, c, 1, 1, LIE_DOWN);
        this.trail(b, p, c, yaw, speed, 46 * k, 6.5 * k, 0.75);
        this.sparks(b, p, c, 5, 1.7);
        lights.add(p.x, p.y, 46 * k, c, 0.9);
        break;
      }
      case 'thunderbolt':
        s.gem.add(p.x, y, p.y, yaw, 13, 17, 13, WHITE, 1, 1, LIE_DOWN);
        s.ring.add(p.x, y, p.y, yaw + Math.PI / 2, 13, 13, 13, c, 1, 0.95, 0, 0, 0.6);
        this.trail(b, p, c, yaw, speed, 80, 13, 0.85);
        this.sparks(b, p, c, 40, 2.2);
        lights.add(p.x, p.y, 110, c, 1.4);
        break;
      case 'egg':
      case 'homing-egg': {
        const k = p.kind === 'egg' ? 1 : 0.62;
        s.orb.add(p.x, y, p.y, yaw, 7 * k, 9.2 * k, 7 * k, SHELL, 0.45, 1, spin * 0.6);
        s.ring.add(p.x, y, p.y, spin * 0.7, 10.5 * k, 10.5 * k, 10.5 * k, c, 1, 0.9, 0.5, 0.4, 0.6);
        if (p.kind === 'homing-egg') this.trail(b, p, c, yaw, speed, 34, 5.5, 0.6);
        this.sparks(b, p, c, 14, 1.7);
        this.ground(b, p, 8 * k);
        lights.add(p.x, p.y, 64 * k, c, 0.8);
        break;
      }
      case 'knife':
        s.blade.add(p.x, y, p.y, yaw, 12, 12, 12, c, 0.95, 1, 0, 0.5);
        this.trail(b, p, c, yaw, speed, 38, 5.5, 0.6);
        lights.add(p.x, p.y, 34, c, 0.6);
        break;
      case 'boulder':
        s.rock.add(p.x, y, p.y, spin * 0.3, r, r, r, WHITE, 0, 1, spin * 0.35, 0, 0, 1);
        for (let i = 0; i < 3; i += 1) {
          const a = spin * 0.6 + i * 2.1;
          s.rock.add(p.x + Math.cos(a) * r * 1.4, y - 3 + i * 3, p.y + Math.sin(a) * r * 1.4, a, 3, 3, 3, WHITE, 0, 1, a, 0, 0, 1);
        }
        s.ring.add(p.x, y, p.y, spin * 0.2, r * 1.45, r * 1.45, r * 1.45, c, 1, 0.8, 0, 1.3, 0.6);
        this.ground(b, p, r * 1.1);
        lights.add(p.x, p.y, r * 4, c, 0.7);
        this.sparks(b, p, c, 10, 1.7);
        break;
      case 'meteor':
        s.rock.add(p.x, y, p.y, spin * 0.3, r, r * 1.2, r, WARM, 0.15, 1, spin * 0.4, 0, 0, 0.5);
        s.gem.add(p.x, y - r * 0.2, p.y, spin, r * 1.25, r * 0.85, r * 1.25, c, 1);
        // Falls from up and to the left, whatever its ground speed says.
        s.streak.add(p.x, y, p.y, Math.PI * 0.1, 95, r * 1.1, r * 1.1, c, 1, 0.4, -1.15, 0, 0.8);
        s.streak.add(p.x, y, p.y, Math.PI * 0.1, 52, r * 0.6, r * 0.6, WHITE, 1, 0.6, -1.15, 0, 0.8);
        this.sparks(b, p, c, 36, 2.6);
        this.ground(b, p, r * (1.6 - Math.min(1, p.z / 400)));
        lights.add(p.x, p.y, r * 6, c, 1.2 - Math.min(1, p.z / 420));
        break;
      case 'herd': {
        // One phantom frog of the stampede: haunches, head, two eyes, all bounding.
        const hop = Math.abs(Math.sin(b.time * 8 + p.id * 1.7));
        const h = 8 + hop * 15;
        const dx = Math.cos(yaw);
        const dy = Math.sin(yaw);
        const tilt = Math.cos(b.time * 8 + p.id * 1.7) * 0.4;
        s.puff.add(p.x - dx * 4, h, p.y - dy * 4, yaw, 15, 12, 13, c, 0.9, 0.62, tilt);
        s.puff.add(p.x + dx * 10, h + 6, p.y + dy * 10, yaw, 10, 8, 11, c, 1, 0.72, tilt);
        for (let k = -1; k <= 1; k += 2) {
          s.orb.add(p.x + dx * 13 - dy * 6 * k, h + 13, p.y + dy * 13 + dx * 6 * k, yaw, 3, 3, 3, GOLD, 1);
          s.streak.add(p.x - dx * 8 - dy * 8 * k, h - 3, p.y - dy * 8 + dx * 8 * k, yaw, 17 + hop * 14, 6, 6, c, 1, 0.6, -0.4);
        }
        this.ground(b, p, 13);
        lights.add(p.x, p.y, 58, c, 0.7);
        if (hop < 0.2) for (let i = trickle(b, 30); i > 0; i -= 1) b.particles.emit(Mote.chip, p.x, 2, p.y, rand(-60, 60), rand(40, 90), rand(-60, 60), c, 2.4, 0.5, 260, 2);
        break;
      }
      case 'glob': {
        const wob = Math.sin(spin * 1.6) * 0.18;
        s.orb.add(p.x, y, p.y, yaw, r * (1 + wob), r * (1 - wob), r, c, 0.85);
        s.orb.add(p.x + 2, y + r * 0.8, p.y, yaw, r * 0.45, r * 0.45, r * 0.45, HOSTILE_HOT, 1);
        this.sparks(b, p, c, 5, 2.2);
        this.ground(b, p, r * 1.15);
        break;
      }
      case 'junk':
        s.junk.add(p.x, y, p.y, spin, r * 1.2, r * 1.2, r * 1.2, WHITE, 0.3, 1, spin * 1.1, 0, 0, 1);
        s.ring.add(p.x, y, p.y, spin * 0.5, r * 1.7, r * 1.7, r * 1.7, c, 1, 1, 0.8, 0.5, 0.35);
        this.ground(b, p, r * 1.2);
        break;
      case 'stone':
        s.rock.add(p.x, y, p.y, spin, r, r, r, HOSTILE_HOT, 0.35, 1, spin, 0, 0, 0.2);
        this.trail(b, p, c, yaw, speed, 30, r * 1.7, 0.75);
        this.ground(b, p, r);
        break;
      case 'feather':
        s.blade.add(p.x, y, p.y, yaw, 13, 11, 12, p.hostile ? HOSTILE_HOT : c, 1, 1, 0, spin * 0.6);
        this.trail(b, p, c, yaw, speed, 40, 7, 0.75);
        this.ground(b, p, 6);
        break;
      case 'straw':
        s.blade.add(p.x, y, p.y, yaw, 14, 9, 7, STRAWISH, 1, 1, 0, spin);
        this.trail(b, p, c, yaw, speed, 30, 6, 0.8);
        this.ground(b, p, 6);
        break;
      case 'blade':
        s.blade.add(p.x, y, p.y, spin * 1.6, r * 1.7, r * 1.4, r * 1.7, HOSTILE_HOT, 0.9);
        s.blade.add(p.x, y, p.y, spin * 1.6 + 1.57, r * 1.7, r * 1.4, r * 1.7, c, 1);
        s.ring.add(p.x, y, p.y, spin, r * 1.55, r * 1.55, r * 1.55, c, 1, 0.8, 0, Math.PI / 2, 0.4);
        this.ground(b, p, r * 1.2);
        break;
      case 'bale':
        s.bale.add(p.x, r + p.z, p.y, yaw, r, r, r, WHITE, 0, 1, -b.time * 5, 0, 0, 1);
        for (let i = 0; i < 3; i += 1) {
          const a = i * 2.1 + b.time * 3;
          s.flame.add(p.x + Math.cos(a) * r * 0.6, p.z + r * 0.9, p.y + Math.sin(a) * r * 0.6, a, r * 0.7, r * rand(0.6, 0.85), r * 0.7, c, 1, 0.85);
        }
        decals.round(Shape.shock, p.x, p.y, r * 1.5, c, 0.9, 0, 3, 1);
        this.ground(b, p, r * 1.3);
        this.sparks(b, p, c, 16, 2.4);
        break;
      case 'orb': {
        const pulse = 1 + Math.sin(spin * 1.4) * 0.09;
        s.orb.add(p.x, y, p.y, spin * 0.2, r * pulse, r * pulse, r * pulse, c, 1);
        s.orb.add(p.x - r * 0.25, y + r * 0.55, p.y + r * 0.3, 0, r * 0.52, r * 0.52, r * 0.52, WHITE, 1);
        this.ground(b, p, r * 1.1);
        break;
      }
      case 'shard':
        s.gem.add(p.x, y, p.y, yaw, r * 1.5, r * 1.9, r * 1.5, c, 1, 1, LIE_DOWN);
        this.trail(b, p, c, yaw, speed, 36, r * 1.2, 0.75);
        this.ground(b, p, r);
        break;
    }
  }
}
