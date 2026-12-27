import { PLAYER_RADIUS, TICK_DT, moveCircle } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import type { Enemy } from '../types';
import type { World } from '../world';
import { spawnZone } from '../zones';
import {
  act, blinkTo, chase, dist, face, findSpot, halt, hazard, interrupt, lead, mayAttack, mindOf, orbit, push, ram, shoot,
  strike, telegraph, windup, type Target
} from './kit';
import { spawnEnemy } from './spawn';

/* ----- Boar: a wall that decides to be somewhere else. ----- */

const CHARGE_LENGTH = 340;
const CHARGE_SPEED = 400;

export function stepBoar(w: World, e: Enemy, t: Target): void {
  switch (e.action) {
    case 'windup':
      if (e.actionT < 0.9) return;
      act(e, 'attack');
      e.mem.hits = 0;
      return;
    case 'attack':
      if (e.mem.bumped > 0 && e.actionT > 0.08) {
        w.fx('shockwave', e.x, e.y, 40);
        e.vx = 0;
        e.vy = 0;
        e.stunT = 1.7;
        act(e, 'stunned');
        e.mem.cd = 1;
        return;
      }
      e.vx = Math.cos(e.aim) * CHARGE_SPEED;
      e.vy = Math.sin(e.aim) * CHARGE_SPEED;
      ram(w, e, e.radius, 1);
      if (e.actionT > CHARGE_LENGTH / CHARGE_SPEED) act(e, 'recover');
      return;
    case 'recover':
      halt(e, 0.18);
      if (e.actionT > 0.9) {
        act(e, 'move');
        e.mem.cd = w.rng.range(1.2, 2.2);
      }
      return;
    default:
      if (t.d > 60) chase(w, e, t, e.speed);
      else orbit(w, e, t, 90, e.speed);
      if (t.d < 250 && t.clear && mayAttack(w, e)) {
        windup(w, e);
        const at = lead(w, t, 0.9, 0.35);
        e.aim = Math.atan2(at.y - e.y, at.x - e.x);
        // The line may end in a wall on purpose: that is the trick to beating it.
        const length = Math.min(CHARGE_LENGTH, mindOf(w).field.clearRun(e.x, e.y, e.aim, CHARGE_LENGTH, 10) + 16);
        telegraph(w, e, 'warn-line', e.x, e.y, 0.9, { angle: e.aim, length, width: e.radius * 2 + 4 });
      }
  }
}

/* ----- Moth: pretty, slow, about to be a crater. ----- */

const BLAST = 70;

export function stepMoth(w: World, e: Enemy, t: Target): void {
  if (e.action === 'windup') {
    push(e, Math.cos(t.angle) * 124, Math.sin(t.angle) * 124);
    return;
  }
  const flutter = Math.sin(w.time * 3.1 + e.mem.seed) * 0.8;
  const bob = 0.75 + 0.35 * Math.sin(w.time * 5.3 + e.mem.seed * 2);
  // The last stretch is a dart, not a drift.
  chase(w, e, t, e.speed * (t.d < 150 ? 1.9 : bob), t.d > 60 ? flutter : 0);
  if (t.d < 64 && mayAttack(w, e)) {
    windup(w, e);
    const radius = BLAST * e.scale;
    telegraph(w, e, 'warn-circle', e.x, e.y, 0.65, { radius }, (z) => {
      w.fx('explosion', e.x, e.y, radius);
      strike(w, e, z, 1);
      // Its friends should have stood further back.
      for (const other of w.enemiesIn(e.x, e.y, radius)) {
        if (other !== e && !other.boss) damageEnemy(w, other, 30, { source: 0, via: 'proc', knockback: 160, fromX: e.x, fromY: e.y });
      }
      if (e.awakened) gravityWell(w, e.x, e.y, 95, 2.4);
      e.mem.spent = 1;
      e.dead = true;
      w.emit({ type: 'kill', kind: e.kind, x: e.x, y: e.y, elite: e.elite, awakened: e.awakened, source: 0 });
    }, true);
  }
}

/** Drags players towards the middle. Slower than walking, so it is a nuisance rather than a trap. */
export function gravityWell(w: World, x: number, y: number, radius: number, life: number, pull = 72): void {
  spawnZone(w, {
    kind: 'gravity', hostile: true, x, y, radius, life,
    onStep: (_, z) => {
      for (const p of w.players) {
        const d = dist(p, z);
        if (p.status !== 'alive' || p.dashT > 0 || d > z.radius || d < 6) continue;
        moveCircle(w.level, p, ((z.x - p.x) / d) * pull * TICK_DT, ((z.y - p.y) / d) * pull * TICK_DT, PLAYER_RADIUS);
      }
    }
  });
}

/* ----- Owl: the one to kill first. ----- */

const TETHER_RANGE = 190;
const REVIVE_EVERY = 8;

function tether(w: World, e: Enemy): void {
  let given = 0;
  for (const ally of w.enemiesIn(e.x, e.y, TETHER_RANGE)) {
    if (ally === e || ally.boss || ally.kind === 'owl' || given >= 3) continue;
    const full = Math.max(ally.maxShield, Math.round(16 + ally.maxHp * 0.3));
    if (ally.shield >= full) continue;
    ally.maxShield = full;
    ally.shield = Math.min(full, ally.shield + full * 0.5);
    w.fx('arc', e.x, e.y, 0, 0, ally.x, ally.y);
    given += 1;
  }
}

function raise(w: World, e: Enemy): boolean {
  const { fallen } = mindOf(w);
  while (fallen.length > 0) {
    const f = fallen.pop();
    if (!f || w.time - f.time > 14 || dist(f, e) > 320) continue;
    const back = spawnEnemy(w, f.kind, f.x, f.y, { awakened: f.awakened, hpScale: 0.6 });
    if (!back) return false;
    back.mem.risen = 1;
    w.fx('summon', f.x, f.y, 26);
    return true;
  }
  return false;
}

export function stepOwl(w: World, e: Enemy, t: Target): void {
  e.mem.tether = (e.mem.tether ?? 1) - TICK_DT;
  if (e.mem.tether <= 0) {
    e.mem.tether = 1.6;
    tether(w, e);
  }
  if (e.awakened) e.mem.raise = (e.mem.raise ?? REVIVE_EVERY * 0.6) - TICK_DT;
  switch (e.action) {
    case 'windup':
      halt(e);
      if (e.mem.n === 1 && e.actionT > 0.8) {
        raise(w, e);
        act(e, 'recover');
      }
      return;
    case 'attack':
    case 'recover':
      halt(e);
      if (e.actionT > 0.7) act(e, 'move');
      return;
    default:
      if (t.d < 130 && t.clear) push(e, -Math.cos(t.angle) * e.speed, -Math.sin(t.angle) * e.speed);
      else orbit(w, e, t, 185, e.speed);
      face(e, t);
      if (e.awakened && e.mem.raise <= 0) {
        e.mem.raise = REVIVE_EVERY;
        if (mindOf(w).fallen.length > 0) {
          e.mem.n = 1;
          windup(w, e);
          return;
        }
      }
      if (t.d < 165 && t.clear && mayAttack(w, e)) {
        e.mem.n = 0;
        e.mem.cd = w.rng.range(3, 4);
        windup(w, e);
        e.aim = t.angle;
        telegraph(w, e, 'warn-cone', e.x, e.y, 0.75, { angle: e.aim, length: 175, width: 1 }, (z) => {
          act(e, 'attack');
          w.fx('howl', e.x, e.y, 175);
          strike(w, e, z, 1);
        });
      }
  }
}

/* ----- Husk: walks like furniture, shoots like a fountain. ----- */

export function stepHusk(w: World, e: Enemy, t: Target): void {
  if (e.awakened && t.d < 85 && (e.mem.blink ?? 0) <= w.time && e.action !== 'stunned') {
    e.mem.blink = w.time + 4.5;
    const x = e.x;
    const y = e.y;
    if (blinkTo(w, e, findSpot(w, t.x, t.y, 170, 235))) {
      interrupt(e);
      act(e, 'move');
      e.mem.cd = 0.5;
      // Leaves something behind for whoever chased it off.
      hazard(w, 'warn-circle', x, y, 0.7, { radius: 48 }, (z) => {
        w.fx('explosion', z.x, z.y, z.radius);
        strike(w, e, z, 0.8);
      });
      return;
    }
  }
  switch (e.action) {
    case 'windup':
      halt(e);
      if (e.actionT < 0.6) return;
      act(e, 'attack');
      e.mem.n = 0;
      return;
    case 'attack': {
      halt(e);
      const arms = e.elite ? 7 : 5;
      const volleys = 7;
      if (e.actionT > e.mem.n * 0.34) {
        const base = e.mem.seed + e.mem.n * 0.31 * e.mem.side;
        for (let i = 0; i < arms; i += 1) shoot(w, e, 'straw', base + (i / arms) * Math.PI * 2, 125, 0.45, 6, 2.6);
        e.aim = base;
        e.mem.n += 1;
        if (e.mem.n >= volleys) act(e, 'recover');
      }
      return;
    }
    case 'recover':
      if (e.actionT > 1.3) {
        act(e, 'move');
        e.mem.side = -e.mem.side;
        e.mem.cd = w.rng.range(0.8, 1.8);
      }
      return;
    default:
      if (t.d > 150 || !t.clear) chase(w, e, t, e.speed);
      else halt(e);
      face(e, t);
      if (t.d < 260 && t.clear && mayAttack(w, e)) windup(w, e);
  }
}
