import { PLAYER_RADIUS, TICK_DT, moveCircle } from '@starbuds/shared';
import type { EnemyKind } from '@starbuds/shared';

import type { Enemy } from '../types';
import type { World } from '../world';
import { inZone, spawnZone } from '../zones';
import { begin, choose, enterPhase, next, rest } from './boss-kit';
import { act, dist, findSpot, hazard, hurt, shoot, strike, telegraph, type Target } from './kit';
import { spawnEnemy } from './spawn';

const SPIRAL = 1;
const RAIN = 2;
const PULSE = 3;
const BEAMS = 4;
const ADDS = 5;

export const HEART_RANGE = 460;

/** It cannot move, so it moves the fight instead. After every pattern its shell gapes open. */
export function stepHeart(w: World, e: Enemy, t: Target): void {
  e.vx = 0;
  e.vy = 0;
  e.mem.t += TICK_DT;
  const phase = e.hp <= e.maxHp * 0.33 ? 2 : e.hp <= e.maxHp * 0.66 ? 1 : 0;
  if (phase > e.phase) {
    enterPhase(w, e, phase, 1.6);
    hazard(w, 'warn-ring', e.x, e.y, 0.9, { radius: 240, width: 130 }, (z) => {
      w.fx('collapse', z.x, z.y, z.radius);
      strike(w, e, z, 0.7);
    });
    return;
  }
  switch (e.mem.pat) {
    case SPIRAL:
      spiral(w, e);
      return;
    case RAIN:
      rain(w, e);
      return;
    case PULSE:
      pulse(w, e);
      return;
    case BEAMS:
      beams(w, e);
      return;
    case ADDS:
      adds(w, e, t);
      return;
    default:
      if (e.actionT < (e.mem.rest ?? 0)) return;
      if (e.action === 'recover') {
        act(e, 'idle');
        e.mem.rest = 0.45;
        return;
      }
      if (t.d > HEART_RANGE) {
        // Too far for the show: only the rain reaches out there.
        if (t.d < 1000) begin(w, e, RAIN);
        return;
      }
      begin(w, e, choose(w, e, e.phase === 0
        ? [[SPIRAL, 3], [RAIN, 2.4], [PULSE, 2], [ADDS, 1]]
        : e.phase === 1
          ? [[BEAMS, 3], [SPIRAL, 2], [PULSE, 1.6], [ADDS, 1.2], [RAIN, 1]]
          : [[BEAMS, 3], [SPIRAL, 3], [PULSE, 2.4], [ADDS, 0.9]]));
  }
}

function spiral(w: World, e: Enemy): void {
  if (e.mem.step === 0) {
    if (e.mem.t < 0.7) return;
    act(e, 'attack');
    e.mem.x = w.rng.range(0, Math.PI * 2);
    e.mem.side = w.rng.chance(0.5) ? 1 : -1;
    next(e, 1);
    return;
  }
  const every = 0.17;
  const shots = 17 + e.phase * 3;
  while (e.mem.n < shots && e.mem.t >= e.mem.n * every) {
    const arms = 3 + e.phase;
    const a = e.mem.x + e.mem.n * 0.21 * e.mem.side;
    for (let i = 0; i < arms; i += 1) shoot(w, e, 'orb', a + (i / arms) * Math.PI * 2, 128, 0.45, 9, 3.6);
    // The last phase winds a second, slower spiral against the first.
    if (e.phase === 2 && e.mem.n % 2 === 0) {
      const b = e.mem.x - e.mem.n * 0.16 * e.mem.side;
      for (let i = 0; i < 3; i += 1) shoot(w, e, 'shard', b + (i / 3) * Math.PI * 2, 96, 0.45, 8, 4);
    }
    e.mem.n += 1;
  }
  if (e.mem.n >= shots && e.mem.t > shots * every + 0.5) rest(e, 2);
}

function rain(w: World, e: Enemy): void {
  if (e.mem.t < 0.5) return;
  if (e.action === 'windup') act(e, 'attack');
  const waves = 3 + e.phase;
  if (e.mem.n >= waves) {
    if (e.mem.t > 0.5 + waves * 0.7 + 0.6) rest(e, 1.8);
    return;
  }
  if (e.mem.t < 0.5 + e.mem.n * 0.7) return;
  e.mem.n += 1;
  const impact = (x: number, y: number): void => {
    hazard(w, 'warn-circle', x, y, 0.95, { radius: 50 }, (z) => {
      w.fx('meteor-impact', z.x, z.y, z.radius);
      strike(w, e, z, 0.85);
    });
  };
  for (const p of w.players) {
    if (p.status !== 'alive') continue;
    impact(p.x + p.vx * 0.35, p.y + p.vy * 0.35);
    for (let i = 0; i < 2 + e.phase; i += 1) {
      const a = w.rng.range(0, Math.PI * 2);
      const r = w.rng.range(80, 170);
      impact(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
    }
  }
}

/** Drags everyone in, then goes off. Walk against it early or dash at the end. */
function pulse(w: World, e: Enemy): void {
  const drag = 1.7;
  const blast = 165;
  if (e.mem.step === 0) {
    spawnPull(w, e, drag);
    telegraph(w, e, 'warn-circle', e.x, e.y, drag, { radius: blast }, (z) => {
      act(e, 'attack');
      w.fx('collapse', e.x, e.y, blast);
      strike(w, e, z, 1.1);
      if (e.phase > 0) {
        hazard(w, 'warn-ring', e.x, e.y, 0.75, { radius: 290, width: 120 }, (ring) => {
          w.fx('shockwave', ring.x, ring.y, ring.radius);
          strike(w, e, ring, 0.8);
        });
      }
      next(e, 2);
    });
    next(e, 1);
  } else if (e.mem.step === 2 && e.mem.t > 0.9) rest(e, 2.1);
}

function spawnPull(w: World, e: Enemy, life: number): void {
  const cast = e.mem.cast;
  spawnZone(w, {
    kind: 'gravity', hostile: true, x: e.x, y: e.y, radius: 380, life,
    onStep: (_, z) => {
      if (e.dead || e.mem.cast !== cast) {
        z.dead = true;
        return;
      }
      const pull = 45 + 65 * (z.t / z.life);
      for (const p of w.players) {
        const d = dist(p, z);
        if (p.status !== 'alive' || p.dashT > 0 || d > z.radius || d < 60) continue;
        moveCircle(w.level, p, ((z.x - p.x) / d) * pull * TICK_DT, ((z.y - p.y) / d) * pull * TICK_DT, PLAYER_RADIUS);
      }
    }
  });
}

/** Lighthouse beams. Slow enough to walk ahead of close in; further out, dash across. */
function beams(w: World, e: Enemy): void {
  const arms = 2 + e.phase;
  const length = 440;
  const width = 26;
  if (e.mem.step === 0) {
    e.mem.x = w.rng.range(0, Math.PI * 2);
    e.mem.side = w.rng.chance(0.5) ? 1 : -1;
    const spin = e.mem.side * (0.38 + e.phase * 0.05);
    const cast = e.mem.cast;
    for (let i = 0; i < arms; i += 1) {
      const angle = e.mem.x + (i / arms) * Math.PI * 2;
      telegraph(w, e, 'warn-line', e.x, e.y, 1, { angle, length, width }, () => {
        spawnZone(w, {
          kind: 'beam', hostile: true, x: e.x, y: e.y, angle, length, width, life: 4.2,
          onStep: (_, z) => {
            if (e.dead || e.mem.cast !== cast) {
              z.dead = true;
              return;
            }
            z.angle += spin * Math.min(1, z.t * 1.5) * TICK_DT;
            for (const p of w.players) {
              if (p.status === 'alive' && inZone(z, p.x, p.y, PLAYER_RADIUS * 0.3)) hurt(w, e, p, 0.8, p.x, p.y);
            }
          }
        });
      });
    }
    next(e, 1);
  } else if (e.mem.step === 1 && e.mem.t > 1) {
    act(e, 'attack');
    next(e, 2);
  } else if (e.mem.step === 2 && e.mem.t > 4.3) rest(e, 2);
}

const ADD_KINDS: readonly EnemyKind[] = ['crow', 'fox', 'moth', 'raccoon', 'weasel', 'skunk'];

function adds(w: World, e: Enemy, t: Target): void {
  if (e.mem.step === 0) {
    if (e.mem.t < 0.9) return;
    act(e, 'attack');
    const kind = w.rng.pick(ADD_KINDS);
    const wanted = kind === 'crow' ? 8 : 2 + e.phase + w.players.length;
    const count = Math.min(wanted, 34 - w.enemies.length);
    for (let i = 0; i < count; i += 1) {
      const spot = findSpot(w, t.x, t.y, 160, 250);
      if (spot && spawnEnemy(w, kind, spot.x, spot.y, { awakened: true })) w.fx('summon', spot.x, spot.y, 24);
    }
    next(e, 1);
  } else if (e.mem.t > 0.4) rest(e, 1.6);
}

