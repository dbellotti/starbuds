import { HURT_IFRAMES, PLAYER_RADIUS, TICK_DT, circleBlocked, clamp } from '@starbuds/shared';
import type { EnemyAction, EnemyKind, ProjectileKind, ZoneKind } from '@starbuds/shared';

import { damagePlayer } from '../combat';
import { spawnProjectile } from '../projectiles';
import type { Enemy, Player, Projectile, Zone } from '../types';
import type { World } from '../world';
import { inZone, spawnZone } from '../zones';
import { FlowField } from './nav';

/** Body used against walls. Smaller than the art so nobody wedges in a one-tile gap. */
export const WALK_RADIUS = 13;
export const walkRadius = (e: Enemy): number => Math.min(WALK_RADIUS, e.radius);

export const BERRY_HEAL = 14;

export interface Fallen {
  kind: EnemyKind;
  awakened: boolean;
  x: number;
  y: number;
  time: number;
}

/** Per-world scratch that is not plain numbers. Rebuilt whenever the level changes. */
export interface Mind {
  levelVersion: number;
  field: FlowField;
  nextField: number;
  /** Regular enemies currently winding up or attacking. */
  busy: number;
  busyMax: number;
  fallen: Fallen[];
}

const minds = new WeakMap<World, Mind>();

export function mindOf(w: World): Mind {
  let m = minds.get(w);
  if (!m || m.levelVersion !== w.levelVersion) {
    m = { levelVersion: w.levelVersion, field: new FlowField(w.level), nextField: 0, busy: 0, busyMax: 4, fallen: [] };
    minds.set(w, m);
    m.field.compute([w.level.spawn]);
  }
  return m;
}

/* ----- Targets ----- */

/** What an enemy is after this tick. Reused between enemies; never keep a reference. */
export interface Target {
  x: number;
  y: number;
  d: number;
  angle: number;
  /** Null when chasing a decoy. */
  player: Player | null;
  /** Straight walkable line to the target. */
  clear: boolean;
}
const target: Target = { x: 0, y: 0, d: 0, angle: 0, player: null, clear: false };

const DECOY_RANGE = 280;

export function acquire(w: World, e: Enemy): Target | null {
  let p: Player | undefined;
  if (e.tauntT > 0) p = w.player(e.tauntedBy);
  if (!p || p.status !== 'alive') {
    p = undefined;
    const current = w.player(e.targetId);
    if (current?.status === 'alive') p = current;
    // Re-think now and then, and only switch for someone clearly nearer.
    if (!p || (w.tick + e.id) % 12 === 0) {
      const near = w.nearestPlayer(e.x, e.y);
      if (near && (!p || dist(near, e) < dist(p, e) * 0.75)) p = near;
    }
    if (!p) return null;
    e.targetId = p.id;
  }
  target.player = p;
  target.x = p.x;
  target.y = p.y;
  if (!e.boss && e.tauntT <= 0) {
    let best = DECOY_RANGE;
    for (const z of w.zones) {
      if (z.kind !== 'decoy' || z.dead) continue;
      const d = dist(z, e);
      if (d >= best) continue;
      best = d;
      target.player = null;
      target.x = z.x;
      target.y = z.y;
    }
  }
  target.d = Math.hypot(target.x - e.x, target.y - e.y);
  target.angle = Math.atan2(target.y - e.y, target.x - e.x);
  if (e.mem.los === undefined || (w.tick + e.id) % 6 === 0) {
    e.mem.los = target.d < 420 && mindOf(w).field.clearLine(e.x, e.y, target.x, target.y, walkRadius(e)) ? 1 : 0;
  }
  // Scraping along a wall: trust the flow field until the next look.
  if (e.mem.bumped > 0) e.mem.los = 0;
  target.clear = e.mem.los === 1;
  return target;
}

export function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/* ----- Actions ----- */

export function act(e: Enemy, action: EnemyAction): void {
  e.action = action;
  e.actionT = 0;
}

/** Cancels whatever telegraph this enemy had running. */
export function interrupt(e: Enemy): void {
  e.mem.cast += 1;
}

/** Crowds take turns: only so many regular enemies may be mid-attack at once. */
export function mayAttack(w: World, e: Enemy): boolean {
  if (e.mem.cd > 0) return false;
  if (e.elite || e.boss) return true;
  const m = mindOf(w);
  if (m.busy >= m.busyMax) return false;
  m.busy += 1;
  return true;
}

export function windup(w: World, e: Enemy): void {
  e.vx = 0;
  e.vy = 0;
  act(e, 'windup');
  w.emit({ type: 'enemy-cast', id: e.id, kind: e.kind, x: e.x, y: e.y });
}

/* ----- Movement ----- */

const dir = { x: 0, y: 0 };

/** Blend towards a velocity. `grip` 1 = instant. */
export function push(e: Enemy, vx: number, vy: number, grip = 0.22): void {
  e.vx += (vx - e.vx) * grip;
  e.vy += (vy - e.vy) * grip;
}

/** Head for the target: straight when the way is clear, along the flow field when it is not. */
export function chase(w: World, e: Enemy, t: Target, speed: number, weave = 0): void {
  if (t.clear) {
    const a = t.angle + weave;
    push(e, Math.cos(a) * speed, Math.sin(a) * speed);
  } else if (mindOf(w).field.direction(e.x, e.y, dir)) {
    push(e, dir.x * speed, dir.y * speed, 0.35);
  } else {
    push(e, Math.cos(t.angle) * speed, Math.sin(t.angle) * speed);
  }
  face(e, t);
}

/** Circle the target at `radius`; falls back to chasing without a clear line. */
export function orbit(w: World, e: Enemy, t: Target, radius: number, speed: number): void {
  if (!t.clear || t.d > radius * 1.8) {
    chase(w, e, t, speed);
    return;
  }
  if (e.mem.bumped > 0) e.mem.side = -e.mem.side;
  const inward = clamp((t.d - radius) / 40, -1, 1);
  const a = t.angle + e.mem.side * (Math.PI / 2) * (1 - Math.abs(inward) * 0.6);
  const s = inward < 0 ? -1 : 1;
  const bx = Math.cos(a) + Math.cos(t.angle) * inward * (s < 0 ? 1.3 : 0.6);
  const by = Math.sin(a) + Math.sin(t.angle) * inward * (s < 0 ? 1.3 : 0.6);
  const n = Math.hypot(bx, by) || 1;
  push(e, (bx / n) * speed, (by / n) * speed, 0.16);
  face(e, t);
}

export function halt(e: Enemy, grip = 0.3): void {
  e.vx *= 1 - grip;
  e.vy *= 1 - grip;
}

export function face(e: Enemy, t: { angle: number }, rate = 0.3): void {
  e.aim += angleDiff(t.angle, e.aim) * rate;
}

/** A free, reachable spot between rMin and rMax from a point. */
export function findSpot(
  w: World, x: number, y: number, rMin: number, rMax: number, body = WALK_RADIUS, tries = 14
): { x: number; y: number } | null {
  const { field } = mindOf(w);
  for (let i = 0; i < tries; i += 1) {
    const a = w.rng.range(0, Math.PI * 2);
    const r = w.rng.range(rMin, rMax);
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (field.distance(px, py) < Infinity && !circleBlocked(w.level, px, py, body)) return { x: px, y: py };
  }
  return null;
}

export function blinkTo(w: World, e: Enemy, spot: { x: number; y: number } | null): boolean {
  if (!spot) return false;
  w.fx('blink', e.x, e.y, e.radius, 0, spot.x, spot.y);
  e.x = spot.x;
  e.y = spot.y;
  e.vx = 0;
  e.vy = 0;
  e.mem.los = 0;
  return true;
}

/* ----- Damage ----- */

const ledgers = new WeakMap<World, Record<string, number>>();

/** Damage dealt to players so far by `kind` or `kind:source`. For balance tools; the sim never reads it. */
export function damageLedger(w: World): Record<string, number> {
  let l = ledgers.get(w);
  if (!l) ledgers.set(w, (l = {}));
  return l;
}

function blame(w: World, key: string, dealt: number): void {
  if (dealt <= 0) return;
  const l = damageLedger(w);
  l[key] = (l[key] ?? 0) + dealt;
}

/** However late it is, nobody goes from full health to the floor in fewer than three blows. */
const WORST_BLOW = 0.42;

export function hurt(w: World, e: Enemy, p: Player, scale: number, x = e.x, y = e.y): number {
  const dealt = damagePlayer(w, p, Math.min(e.damage * scale, p.stats.maxHp * WORST_BLOW), e, x, y);
  if (dealt > 0) leech(w, e, dealt);
  blame(w, e.kind, dealt);
  return dealt;
}

export function leech(w: World, e: Enemy, dealt: number): void {
  if (e.dead || !e.affixes.includes('leech')) return;
  e.hp = Math.min(e.maxHp, e.hp + dealt * 6);
  w.fx('shockwave', e.x, e.y, e.radius * 1.5);
}

/** Hits every living player inside the zone. */
export function strike(w: World, e: Enemy, z: Zone, scale: number): void {
  for (const p of w.players) {
    if (p.status === 'alive' && inZone(z, p.x, p.y, PLAYER_RADIUS * 0.4)) hurt(w, e, p, scale, z.x, z.y);
  }
}

/** Body slam used by lunges: each player at most once per attack (`mem.hits` is a bit set by player index). */
export function ram(w: World, e: Enemy, reach: number, scale: number): void {
  for (let i = 0; i < w.players.length; i += 1) {
    const p = w.players[i];
    if (p.status !== 'alive' || e.mem.hits & (1 << i)) continue;
    if (dist(p, e) > reach + PLAYER_RADIUS * 0.8) continue;
    e.mem.hits |= 1 << i;
    hurt(w, e, p, scale);
  }
}

const HAZARD_TICK = 0.45;

/**
 * Ground hazards must not hand out i-frames, or standing in poison would be a defence.
 * They keep their own per-player timer so overlapping puddles do not multiply.
 */
export function scorch(w: World, z: Zone, damage: number, attacker: Enemy | null = null): void {
  for (const p of w.players) {
    if (p.status !== 'alive' || p.iframes > 0 || p.dashT > 0 || !inZone(z, p.x, p.y, 2)) continue;
    const key = `hz${p.id}`;
    if (w.time < (w.mem[key] ?? 0)) continue;
    w.mem[key] = w.time + HAZARD_TICK;
    const before = p.iframes;
    blame(w, `${attacker?.kind ?? 'world'}:${z.kind}`, damagePlayer(w, p, damage, attacker, z.x, z.y));
    // A mutation or save may have granted real i-frames; only undo the ordinary ones.
    if (p.status === 'alive' && p.iframes <= 0.5) p.iframes = before;
  }
}

export function puddle(
  w: World, e: Enemy, kind: ZoneKind, x: number, y: number, radius: number, life: number, damage: number,
  extra: Partial<Zone> = {}
): Zone {
  return spawnZone(w, {
    kind, hostile: true, x, y, radius, life, tickEvery: 0.15, ...extra, onTick: (_, z) => scorch(w, z, damage, e)
  });
}

/* ----- Telegraphs and shots ----- */

type Shape = Partial<Pick<Zone, 'radius' | 'angle' | 'length' | 'width'>>;

/** A warning tied to its caster: dies with it, or when it is interrupted. */
export function telegraph(
  w: World, e: Enemy, kind: ZoneKind, x: number, y: number, life: number, shape: Shape,
  onFire?: (z: Zone) => void, follow = false
): Zone {
  const cast = e.mem.cast;
  return spawnZone(w, {
    kind, hostile: true, x, y, life, ...shape,
    onStep: (_, z) => {
      if (e.dead || e.mem.cast !== cast) z.dead = true;
      else if (follow) {
        z.x = e.x;
        z.y = e.y;
      }
    },
    onEnd: onFire ? (_, z) => onFire(z) : undefined
  });
}

/** A warning that goes off whatever happens to its caster. */
export function hazard(
  w: World, kind: ZoneKind, x: number, y: number, life: number, shape: Shape, onFire: (z: Zone) => void
): Zone {
  return spawnZone(w, { kind, hostile: true, x, y, life, ...shape, onEnd: (_, z) => onFire(z) });
}

export function shoot(
  w: World, e: Enemy, kind: ProjectileKind, angle: number, speed: number, scale: number, radius: number, ttl: number,
  extra: Partial<Projectile> = {}
): Projectile {
  const damage = e.damage * scale;
  return spawnProjectile(w, {
    kind, hostile: true, owner: e.id, x: e.x, y: e.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    radius, damage, ttl, ...extra,
    onHit: (_, __, hit) => {
      // Fresh i-frames mean it landed rather than being dodged.
      if (!('iframes' in hit) || hit.iframes < HURT_IFRAMES - 0.001) return;
      blame(w, `${e.kind}:${kind}`, damage);
      leech(w, e, damage);
    }
  });
}

/** A lobbed shot: arcs over walls, with its landing spot marked. Destroying the shot cancels the landing. */
export function lob(
  w: World, e: Enemy, kind: ProjectileKind, x: number, y: number, flight: number, radius: number, scale: number,
  onLand?: (z: Zone) => void
): void {
  const shot = spawnProjectile(w, {
    kind, hostile: true, owner: e.id, x: e.x, y: e.y, vx: (x - e.x) / flight, vy: (y - e.y) / flight,
    radius: 8, damage: 0, ttl: flight, collides: false, ghost: true,
    onStep: (_, p) => {
      const u = clamp(1 - p.ttl / flight, 0, 1);
      p.z = 4 * 70 * u * (1 - u);
    }
  });
  spawnZone(w, {
    kind: 'warn-circle', hostile: true, x, y, life: flight, radius,
    onStep: (_, z) => {
      if ((shot.dead && shot.ttl > TICK_DT) || !shot.hostile) z.dead = true;
    },
    onEnd: (_, z) => {
      strike(w, e, z, scale);
      onLand?.(z);
    }
  });
}

/** Where the target will be if it keeps going, partially: enough to matter, not enough to feel psychic. */
export function lead(w: World, t: Target, seconds: number, amount = 0.6): { x: number; y: number } {
  const vx = t.player ? clamp(t.player.vx, -190, 190) : 0;
  const vy = t.player ? clamp(t.player.vy, -190, 190) : 0;
  const x = t.x + vx * seconds * amount;
  const y = t.y + vy * seconds * amount;
  return mindOf(w).field.solidTile(Math.floor(x / 32), Math.floor(y / 32)) ? { x: t.x, y: t.y } : { x, y };
}
