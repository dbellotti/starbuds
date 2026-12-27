import { TICK_DT, clamp, moveCircle } from '@starbuds/shared';
import type { PlayerAction } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import type { Enemy, HitOptions, HitVia, Player } from '../types';
import type { World } from '../world';

export const stacks = (p: Player, id: string): number => p.build.get(id) ?? 0;
export const has = (p: Player, id: string): boolean => (p.build.get(id) ?? 0) > 0;
export const isBruiser = (p: Player): boolean => p.classId === 'frog' || p.classId === 'snake';

/** Ten stacks of Bad Temper with the capstone taken. */
export function isUnit(p: Player): boolean {
  return (p.mem.temper ?? 0) >= 10 && has(p, 'frog.frenzy.5');
}

/** Every situational damage bonus lives here so all abilities agree. */
export function power(p: Player): number {
  let mul = p.stats.damage;
  if (p.hp < p.stats.maxHp / 2 && has(p, 'frog.frenzy.2')) mul *= 1.2;
  if (isUnit(p)) mul *= 1.5;
  if (p.mem.shared) mul *= 1.25;
  return mul;
}

export function area(p: Player): number {
  return p.stats.area * (isUnit(p) ? 1.4 : 1);
}

export function attackRate(p: Player): number {
  return p.stats.attackSpeed + (p.mem.temper ?? 0) * 0.05;
}

const ACTION_TIME: Record<PlayerAction, number> = { none: 0, primary: 0.25, secondary: 0.4, ultimate: 0.7, dash: 0.18 };

export function act(w: World, p: Player, action: PlayerAction, combo = 0): void {
  w.emit({ type: 'cast', player: p.id, ability: action, combo });
  // Basic attacks never cut a bigger animation short.
  if (action === 'primary' && p.action !== 'none' && p.action !== 'primary') return;
  p.action = action;
  p.actionT = 0;
}

export function stepAction(p: Player): void {
  p.actionT += TICK_DT;
  if (p.action !== 'none' && p.actionT >= ACTION_TIME[p.action] && !p.mem.rush) {
    p.action = 'none';
    p.actionT = 0;
  }
}

/** Cursor position, clamped to `range` from the player. */
export function aimPoint(p: Player, range: number): { x: number; y: number } {
  const dx = p.input.ax - p.x;
  const dy = p.input.ay - p.y;
  const d = Math.hypot(dx, dy);
  const k = d > range ? range / d : 1;
  return { x: p.x + dx * k, y: p.y + dy * k };
}

/** Big bodies still fit through one-tile gaps, matching how enemies walk. */
export const wallBody = (e: Enemy): number => Math.min(13, e.radius);

/** Drags an enemy toward a point. Bosses ignore it and heavy bodies resist. */
export function pull(w: World, e: Enemy, x: number, y: number, speed: number): void {
  if (e.boss) return;
  const dx = x - e.x;
  const dy = y - e.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return;
  const move = Math.min(d, (speed * TICK_DT) / Math.max(1, e.radius / 13));
  moveCircle(w.level, e, (dx / d) * move, (dy / d) * move, wallBody(e));
}

export function pullIn(w: World, x: number, y: number, r: number, speed: number): void {
  for (const e of w.enemiesIn(x, y, r)) pull(w, e, x, y, speed);
}

/** Damages everything in a circle and returns what was hit. */
export function blast(
  w: World, p: Player, x: number, y: number, r: number, amount: number, via: HitVia, extra: Partial<HitOptions> = {}
): Enemy[] {
  const hit = w.enemiesIn(x, y, r);
  for (const e of hit) damageEnemy(w, e, amount, { source: p.id, via, fromX: x, fromY: y, ...extra });
  return hit;
}

/** Overlapping patches of one trail share a clock, so standing in two never hurts twice. */
export class TrailClock {
  private next = new Map<number, number>();
  constructor(private every: number) {}

  ready(w: World, e: Enemy): boolean {
    if ((this.next.get(e.id) ?? 0) > w.time + 1e-6) return false;
    this.next.set(e.id, w.time + this.every);
    return true;
  }
}

/** 0..1 -> parabola peaking at 1. */
export const arc = (t: number): number => 4 * clamp(t, 0, 1) * (1 - clamp(t, 0, 1));

export const angleOff = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
