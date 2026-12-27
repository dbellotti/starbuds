import { circleBlocked, type ClassId, type EnemyKind } from '@starbuds/shared';

import type { Enemy, Player } from '../src/types.ts';
import { World } from '../src/world.ts';

export const REGULARS: EnemyKind[] = ['crow', 'fox', 'skunk', 'weasel', 'raccoon', 'hawk', 'boar', 'moth', 'owl', 'husk'];

export function makeWorld(o: { seed?: number; stage?: number; night?: number; classes?: ClassId[]; quiet?: boolean } = {}): World {
  const classes = o.classes ?? ['frog'];
  const w = new World({
    seed: o.seed ?? 7, night: o.night ?? 1, solo: false, startStage: o.stage ?? 0,
    players: classes.map((classId, i) => ({ id: i + 1, name: `p${i + 1}`, classId, ranks: {} }))
  });
  // `quiet` keeps the director from adding its own guests.
  if (o.quiet ?? true) w.mem.quiet = 1;
  return w;
}

/** Tough enough to be hit all day, without touching the damage path. */
export function fatten(p: Player): void {
  p.winds = 0;
  p.stats.maxHp = 1e6;
  p.hp = 1e6;
}

export function run(w: World, seconds: number, each?: () => boolean | void): boolean {
  for (let i = 0; i < seconds * 30; i += 1) {
    w.step();
    if (each?.()) return true;
  }
  return false;
}

/** Throws if anything is NaN or any enemy stands inside a wall. */
export function assertSane(w: World): void {
  for (const e of w.enemies) {
    for (const v of [e.x, e.y, e.vx, e.vy, e.kx, e.ky, e.hp, e.aim, e.actionT, e.damage, e.shield]) {
      if (!Number.isFinite(v)) throw new Error(`${e.kind} has a non-finite number at tick ${w.tick}`);
    }
    if (circleBlocked(w.level, e.x, e.y, Math.min(e.radius, 13) - 0.5)) {
      throw new Error(`${e.kind} (${e.action}) is inside a wall at ${e.x},${e.y}, tick ${w.tick}`);
    }
  }
  for (const p of w.players) if (![p.x, p.y, p.hp, p.xp].every(Number.isFinite)) throw new Error('player has NaN');
  for (const s of w.projectiles) if (![s.x, s.y, s.vx, s.vy, s.z].every(Number.isFinite)) throw new Error(`${s.kind} has NaN`);
  for (const z of w.zones) if (![z.x, z.y, z.angle, z.t].every(Number.isFinite)) throw new Error(`${z.kind} has NaN`);
}

export const bossOf = (w: World): Enemy | undefined => w.enemy(w.stage.bossId);
