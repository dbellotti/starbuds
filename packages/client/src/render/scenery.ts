import { REVIVE_RADIUS, RIFT_RADIUS, SHARD_RADIUS, type EnemySnap, type OrbitalSnap, type PickupSnap, type PlayerSnap, type StageState } from '@starbuds/shared';

import { Shape } from './decals';
import { GOLD, HEAL, HOSTILE, METEOR, METEOR_TINTS, WARM, rgb, type Rgb } from './palette';
import { Mote } from './particles';
import { rand, share, trickle, veil, type Brush } from './stage';
import type { FixedLight, WorldMeshes } from './terrain';

const WHITE: Rgb = [1, 1, 1];
const DARK: Rgb = [0.04, 0.02, 0.06];
const SPENT: Rgb = rgb(0x5a5568);
const ICE = rgb(METEOR);
const BLEED: Rgb = rgb(0xff5a5a);
const LANTERN: Rgb = [1, 0.82, 0.58];
/** Experience: brighter and bluer than anything the biomes own. */
const MOTE: Rgb[] = [rgb(0xa8e6ff), rgb(0xd8f3ff), rgb(0x86d4ff)];
const SPARK: Rgb = [0.45, 0.8, 1.2];
/** Offset x, z, height, radius, lean x, lean z. The tall one is what you see from across the map. */
const CLUSTER = [
  [0, 0, 46, 15, 0.1, 0.06], [-19, 7, 27, 10, 0.42, -0.1], [18, 9, 31, 11, -0.36, -0.12], [5, 20, 18, 8, -0.05, -0.5],
  [-8, -17, 29, 10, 0.12, 0.3], [21, -11, 17, 7, -0.6, 0.2]
] as const;

/** A tall cluster of meteor crystal. `life` 0 = spent and dark, 1 = humming. */
export function drawShard(b: Brush, x: number, y: number, life: number, active: boolean, scale = 1): void {
  const breathe = Math.sin(b.time * (active ? 7 : 1.8));
  for (let i = 0; i < CLUSTER.length; i += 1) {
    const [ox, oz, h, r, lx, lz] = CLUSTER[i];
    const tall = h * scale * (life > 0 ? 1 + breathe * 0.015 : 0.72);
    b.shapes.gem.add(
      x + ox * scale, tall * 0.72, y + oz * scale, i * 1.3, r * 2 * scale, tall, r * 2 * scale,
      life > 0 ? METEOR_TINTS[i % METEOR_TINTS.length] : SPENT, life > 0 ? 0.72 + breathe * 0.1 : 0, 1, -lx, -lz
    );
  }
  if (life > 0) {
    b.shapes.orb.add(x, 112 * scale + breathe * 4, y, b.time, 5 * scale, 5 * scale, 5 * scale, WHITE, 1);
    b.shapes.ring.add(x, 112 * scale + breathe * 4, y, b.time * 0.9, 15 * scale, 15 * scale, 15 * scale, ICE, 1, 1, 0, 1.2, 0.5);
    b.lights.add(x, y, 190 * scale, ICE, active ? 1.1 + breathe * 0.12 : 0.95);
  }
}

const contested: [number, number, number] = [0, 0, 0];

/** 0..1: how badly the enemies standing in a ring are holding it back. The sim stops counting at eight. */
function pressure(x: number, y: number, enemies: readonly EnemySnap[]): number {
  let foes = 0;
  for (const e of enemies) if (Math.hypot(e.x - x, e.y - y) < SHARD_RADIUS) foes += 1;
  return Math.min(1, foes / 8);
}

export function drawStage(b: Brush, stage: StageState, enemies: readonly EnemySnap[]): void {
  for (const s of stage.shards) {
    drawShard(b, s.x, s.y, s.done ? 0 : 1, s.active);
    if (s.done) continue;
    // The ring sours and its pull weakens while enemies stand in it, so clearing it is visibly the job.
    const held = s.active ? pressure(s.x, s.y, enemies) : 0;
    const mix = held > 0 ? 0.35 + held * 0.65 : 0;
    for (let i = 0; i < 3; i += 1) contested[i] = ICE[i] + (HOSTILE[i] - ICE[i]) * mix;
    b.decals.round(Shape.dial, s.x, s.y, SHARD_RADIUS, contested, s.active || s.progress > 0 ? 0.95 : 0.5, s.progress, 6);
    if (s.active) {
      const pull = (b.time * 1.1) % 1;
      b.decals.round(Shape.shock, s.x, s.y, SHARD_RADIUS * (1 - pull * 0.8), contested, pull * 0.6 * (1 - held * 0.7), 0, 5, 3, 0.7);
      b.shapes.streak.add(s.x, 50, s.y, 0, 230, 15, 15, ICE, 1, 0.2 + 0.25 * s.progress, -Math.PI / 2, 0.4, 0.9);
      for (let i = trickle(b, 40 * (1 - held * 0.8)); i > 0; i -= 1) {
        const a = rand(0, 6.28);
        const v = SHARD_RADIUS * 1.5;
        b.particles.emit(Mote.spark, s.x + Math.cos(a) * SHARD_RADIUS, 4, s.y + Math.sin(a) * SHARD_RADIUS, -Math.cos(a) * v, 60, -Math.sin(a) * v, METEOR_TINTS[i % 5], 2.8, 0.8, 0, 1.2);
      }
    } else {
      for (let i = trickle(b, 4); i > 0; i -= 1) {
        b.particles.emit(Mote.spark, s.x + rand(-26, 26), 10, s.y + rand(-20, 20), rand(-6, 6), rand(22, 46), rand(-6, 6), METEOR_TINTS[Math.floor(rand(0, 5))], 2.2, 2, 0, 0.4);
      }
    }
  }
  if (stage.rift) drawRift(b, stage.rift.x, stage.rift.y, stage.rift.progress);
}

function drawRift(b: Brush, x: number, y: number, progress: number): void {
  const hum = Math.sin(b.time * 3);
  b.decals.round(Shape.blob, x, y, RIFT_RADIUS * 1.5, DARK, 0.7);
  b.decals.round(Shape.swirl, x, y, RIFT_RADIUS, ICE, 0.95, 0, 0, 0, 0.35);
  b.decals.round(Shape.dial, x, y, RIFT_RADIUS + 9, WHITE, 0.9, progress, 5);
  for (let i = 0; i < 4; i += 1) {
    const r = 40 - i * 8 + hum * 2;
    b.shapes.ring.add(x, 50, y, 0.2 + Math.sin(b.time * 0.6 + i) * 0.25, r, r * 1.16, r, i === 3 ? WHITE : METEOR_TINTS[i], 1, 1, b.time * (1.3 + i * 0.5) * (i % 2 ? -1 : 1), 0, 0.45);
  }
  b.shapes.orb.add(x, 50, y, b.time, 9 + hum, 13 + hum, 5, WHITE, 1);
  b.shapes.streak.add(x, 0, y, 0, 250, 38, 38, ICE, 1, 0.24, -Math.PI / 2, 0.4, 0.95);
  for (let i = trickle(b, 34); i > 0; i -= 1) {
    const a = rand(0, 6.28);
    b.particles.emit(Mote.spark, x + Math.cos(a) * RIFT_RADIUS, 2, y + Math.sin(a) * RIFT_RADIUS, -Math.sin(a) * 60, rand(50, 100), Math.cos(a) * 60, METEOR_TINTS[i % 5], 2.8, 1.2, 0, 0.9);
  }
  b.lights.add(x, y, 190, ICE, 1.15);
}

export function drawPickups(b: Brush, list: PickupSnap[]): void {
  const { shapes: s, decals, lights } = b;
  // A field of motes is one bright thing, not eighty.
  const glow = Math.min(b.calm, Math.max(0.35, 20 / Math.max(20, list.length)));
  for (const p of list) {
    const phase = b.time * 2.6 + p.id * 1.7;
    const bob = Math.sin(phase) * 2;
    switch (p.kind) {
      case 'xp':
        // The only small bright thing on the ground, so it can be read at a glance from across the screen.
        s.gem.add(p.x, 11 + bob * 1.6, p.y, phase, 7, 8.5, 7, MOTE[p.id % 3], 1);
        lights.add(p.x, p.y, 24, SPARK, 1.15 * glow);
        break;
      case 'xp-big':
        s.gem.add(p.x, 15 + bob * 1.6, p.y, phase, 12, 14, 12, MOTE[p.id % 3], 1);
        s.ring.add(p.x, 15 + bob * 1.6, p.y, -phase * 0.7, 15, 15, 15, ICE, 1, 0.85, 0, 1.2, 0.5);
        lights.add(p.x, p.y, 46, SPARK, 1.3);
        break;
      case 'berry':
        s.berry.add(p.x, 3 + bob * 0.6, p.y, phase * 0.3, 9, 9, 9, WHITE, 0.25, 1, 0, 0, 0, 1);
        decals.round(Shape.shock, p.x, p.y, 15 + bob, HEAL, 0.65, 0, 2.6, p.id, 0.5);
        lights.add(p.x, p.y, 44, HEAL, 0.7);
        break;
      case 'chest':
        s.chest.add(p.x, 0, p.y, -Math.PI / 2 + 1.35, 19, 19, 19, WHITE, 0.12, 1, 0, 0, 0, 1);
        decals.round(Shape.blob, p.x, p.y, 25, DARK, 0.5);
        decals.round(Shape.shock, p.x, p.y, 32 + bob, GOLD, 0.8, 0, 3.5, 2, 0.6);
        s.streak.add(p.x, 0, p.y, 0, 150, 15, 15, GOLD, 1, 0.28, -Math.PI / 2, 0.4, 0.95);
        lights.add(p.x, p.y, 110, GOLD, 1);
        for (let i = trickle(b, 7); i > 0; i -= 1) b.particles.emit(Mote.spark, p.x + rand(-14, 14), 14, p.y + rand(-9, 9), 0, rand(20, 50), 0, GOLD, 2.2, 1.1, 0, 0.6);
        break;
      case 'stardust':
        s.gem.add(p.x, 11 + bob, p.y, phase, 8, 8, 3, GOLD, 1);
        s.gem.add(p.x, 11 + bob, p.y, phase, 8, 8, 3, GOLD, 1, 1, Math.PI / 2);
        lights.add(p.x, p.y, 40, GOLD, 0.8);
        break;
    }
  }
}

/** Companions circling a hero. They fight, so they carry their owner's colour underfoot. */
export function drawOrbitals(b: Brush, list: OrbitalSnap[], players: PlayerSnap[], colorOf: (id: number) => Rgb): void {
  const { shapes: s, decals, lights } = b;
  for (const o of list) {
    let hero: PlayerSnap | null = null;
    for (const p of players) if (p.id === o.owner) hero = p;
    const out = hero ? Math.atan2(o.y - hero.y, o.x - hero.x) : 0;
    const c = colorOf(o.owner);
    veil(b, share(b, o.owner));
    decals.round(Shape.blob, o.x, o.y, o.kind === 'chick' ? 9 : 14, DARK, 0.45);
    if (o.kind === 'chick') {
      const hop = Math.abs(Math.sin(b.time * 9 + o.id));
      s.chick.add(o.x, hop * 5, o.y, out + Math.PI / 2, 8.5, 8.5 * (0.92 + hop * 0.12), 8.5, WHITE, 0.3, 1, 0, 0, 0, 1);
      lights.add(o.x, o.y, 26, c, 0.6);
    } else if (o.kind === 'boulder') {
      s.rock.add(o.x, 15 + Math.sin(b.time * 3 + o.id) * 2, o.y, b.time * 2.4 + o.id, 13, 13, 13, WHITE, 0.12, 1, 0, b.time * 1.7, 0, 1);
      s.ring.add(o.x, 15, o.y, 0, 18, 18, 18, c, 1, 0.8, 0, 0, 0.5);
      lights.add(o.x, o.y, 44, c, 0.9);
    } else {
      const back = out + Math.PI / 2;
      s.gem.add(o.x, 16, o.y, b.time * 3, 13, 13, 13, c, 1);
      s.streak.add(o.x, 16, o.y, back - Math.PI, 40, 9, 9, c, 1, 0.6, 0, 0, 0.85);
      lights.add(o.x, o.y, 46, c, 1);
    }
  }
  veil(b, 1);
}

/** Light that travels with the heroes, and the ring you stand in to help one up. */
export function drawHeroGround(b: Brush, players: PlayerSnap[], colorOf: (id: number) => Rgb, localId: number, guestIds: readonly number[] = []): void {
  // Lanterns of people who stand together add up; four of them must not wash the ground out.
  const lantern = Math.min(0.6, 1.2 / (1 + guestIds.length));
  for (const p of players) {
    if (p.status === 'dead') continue;
    const c = colorOf(p.id);
    if (p.status === 'downed') {
      const beat = 0.6 + 0.4 * Math.sin(b.time * 6);
      b.decals.round(Shape.dial, p.x, p.y, REVIVE_RADIUS, p.revive > 0 ? HEAL : BLEED, 0.55 + 0.4 * beat, p.revive, 6);
      b.lights.add(p.x, p.y, 90, BLEED, beat);
      b.shapes.beam.add(p.x, 0, p.y, 0, 130, 5, 5, p.revive > 0 ? HEAL : BLEED, 1, 0.45, Math.PI / 2, 0, 0.8);
      continue;
    }
    b.lights.add(p.x, p.y, 72, c, 0.42);
    if (p.id === localId || guestIds.includes(p.id)) b.lights.add(p.x, p.y, 330, LANTERN, lantern);
    if (p.ult >= 1) {
      b.decals.round(Shape.shock, p.x, p.y, 24 + Math.sin(b.time * 5) * 2, c, 0.75, 0, 2.6, Math.floor(b.time * 6), 0.6);
      for (let i = trickle(b, 9); i > 0; i -= 1) b.particles.emit(Mote.spark, p.x + rand(-15, 15), 2, p.y + rand(-15, 15), 0, rand(40, 80), 0, c, 2.3, 0.7, 0, 0.8);
    }
  }
}

/** Your own footprint, drawn over every telegraph: "where am I" has to have an answer in the worst of it. */
export function drawLocalRing(b: Brush, players: PlayerSnap[], colorOf: (id: number) => Rgb, localId: number, guestIds: readonly number[] = []): void {
  for (const p of players) {
    if ((p.id !== localId && !guestIds.includes(p.id)) || p.status !== 'alive') continue;
    b.decals.round(Shape.ring, p.x, p.y, 20, DARK, 0.6, 0, 5);
    b.decals.round(Shape.ring, p.x, p.y, 18.5, colorOf(p.id), 1, 0, 2.4, 0, 0.25);
  }
}

/** Fixed lights in view, turning windmills, and drifting motes. */
export function drawAmbience(b: Brush, world: WorldMeshes, x: number, y: number, mote: Rgb, spread = 420): void {
  for (const l of world.lights) if (Math.abs(l.x - x) < 640 && Math.abs(l.z - y) < 560) fixed(b, l);
  for (const m of world.windmills) {
    if (Math.abs(m.x - x) < 520 && Math.abs(m.z - y) < 520) b.shapes.sails.add(m.x, 108, m.z + 14, 0, 1, 1, 1, WHITE, 0, 1, b.time * 0.7 + m.phase, 0, 0, 1);
  }
  if (world.impact) {
    const hum = 0.5 + 0.5 * Math.sin(b.time * 1.1);
    b.decals.round(Shape.crack, world.impact.x, world.impact.z, 215, ICE, 0.3 + 0.14 * hum, 0, 0, 0.4, 0.5);
    b.lights.add(world.impact.x, world.impact.z, 190, ICE, 0.55 + 0.25 * hum);
  }
  for (let i = trickle(b, 5); i > 0; i -= 1) {
    b.particles.emit(Mote.spark, x + rand(-spread, spread), rand(8, 60), y + rand(-spread * 0.7, spread * 0.6), rand(-14, 14), rand(-3, 12), rand(-10, 10), mote, 1.5, rand(2.5, 5), 0, 0.3);
  }
}

function fixed(b: Brush, l: FixedLight): void {
  const flicker = 1 - l.pulse * (0.5 + 0.5 * Math.sin(b.time * 2.3 + l.x * 0.7) * Math.sin(b.time * 5.1 + l.z));
  b.lights.add(l.x, l.z, l.r, l.color, 0.75 * flicker);
}

export { WARM };
