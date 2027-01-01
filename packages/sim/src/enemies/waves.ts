import { AFFIX_IDS, ENEMIES, MIN_VIEW_WIDTH, VIEW_HEIGHT, circleBlocked, couchCentre, couchSpan, tallness } from '@starbuds/shared';
import type { AffixId, EnemyKind } from '@starbuds/shared';

import type { World } from '../world';
import { WALK_RADIUS, findSpot, mindOf } from './kit';
import { spawnEnemy, type SpawnOptions } from './spawn';

const VIEW_ASPECT = 16 / 9;
/** Half extents of what a player can see, with a margin for wide screens and the tilted camera. */
const VIEW_X = 385;
const VIEW_Y = 255;
const NEAR = 330;
const FAR = 480;
/** Where the edges of an upright screen meet the ground, as shares of the view's height; see render/cameraRig.ts. */
const TALL_UP = 0.752;
const TALL_DOWN = 0.513;
/** The far end of the picture is wider than the near end. */
const TALL_SPREAD = 0.154;
/** The camera leans ahead, and bodies have a size. */
const TALL_MARGIN = 60;

interface Group {
  kind: EnemyKind;
  min: number;
  max: number;
  /** Relative chance once unlocked. */
  weight: number;
  /** Extra weight per point of threat past its unlock; negative fades it out. */
  growth: number;
  escort?: EnemyKind;
}

const GROUPS: readonly Group[] = [
  { kind: 'crow', min: 4, max: 7, weight: 4, growth: -0.22 },
  { kind: 'fox', min: 2, max: 3, weight: 3, growth: -0.05 },
  { kind: 'skunk', min: 1, max: 2, weight: 2, growth: -0.05 },
  { kind: 'weasel', min: 1, max: 3, weight: 2.4, growth: 0 },
  { kind: 'raccoon', min: 1, max: 2, weight: 2, growth: 0 },
  { kind: 'hawk', min: 1, max: 2, weight: 2.4, growth: 0.05 },
  { kind: 'boar', min: 1, max: 2, weight: 2.4, growth: 0.15 },
  { kind: 'moth', min: 3, max: 5, weight: 2.4, growth: 0.05 },
  { kind: 'owl', min: 1, max: 1, weight: 1.5, growth: 0.05, escort: 'fox' },
  { kind: 'husk', min: 1, max: 2, weight: 3, growth: 0.2 }
];

export function awakenedChance(w: World): number {
  return Math.min(0.75, Math.max(0, (w.stage.threat - 1.6) * 0.075));
}

function pickGroup(w: World): Group {
  const { threat, index } = w.stage;
  let total = 0;
  const weights = GROUPS.map((g) => {
    const def = ENEMIES[g.kind];
    const open = index >= def.minStage && threat >= def.minThreat;
    const value = open ? Math.max(0.5, g.weight + g.growth * (threat - def.minThreat)) : 0;
    total += value;
    return value;
  });
  let roll = w.rng.range(0, total);
  for (let i = 0; i < GROUPS.length; i += 1) {
    roll -= weights[i];
    if (weights[i] > 0 && roll <= 0) return GROUPS[i];
  }
  return GROUPS[0];
}

/** On somebody's upright screen. The usual check below was measured for screens held sideways. */
export function seenUpright(w: World, x: number, y: number): boolean {
  const here = w.players.filter((p) => p.status !== 'dead' && !p.away);
  for (const p of here) {
    if (tallness(p.aspect) === 1) continue;
    const crew = p.screen === 0 ? [p] : here.filter((q) => q.screen === p.screen);
    const at = couchCentre(crew);
    const height = Math.max(couchSpan(crew, p.aspect), MIN_VIEW_WIDTH / p.aspect);
    const up = at.y - y;
    if (up > height * TALL_UP + TALL_MARGIN || -up > height * TALL_DOWN + TALL_MARGIN) continue;
    if (Math.abs(at.x - x) < (height / 2 + up * TALL_SPREAD) * p.aspect + TALL_MARGIN) return true;
  }
  return false;
}

function seen(w: World, x: number, y: number): boolean {
  if (seenUpright(w, x, y)) return true;
  for (const screen of new Set(w.players.map((p) => p.screen))) {
    const couch = w.players.filter((p) => p.screen === screen && p.status !== 'dead' && !p.away);
    if (screen === 0 || couch.length < 2) continue;
    const at = couchCentre(couch);
    const zoom = couchSpan(couch, VIEW_ASPECT) / VIEW_HEIGHT;
    if (Math.abs(at.x - x) < VIEW_X * zoom && Math.abs(at.y - y) < VIEW_Y * zoom) return true;
  }
  return w.players.some((p) => p.status !== 'dead' && Math.abs(p.x - x) < VIEW_X && Math.abs(p.y - y) < VIEW_Y);
}

/** Off-screen, walkable, and with a real path to somebody. */
export function spawnPoint(w: World): { x: number; y: number } | null {
  const living = w.livingPlayers();
  if (living.length === 0) return null;
  const { field } = mindOf(w);
  let fallback: { x: number; y: number } | null = null;
  for (let i = 0; i < 28; i += 1) {
    const p = living[Math.floor(w.rng.next() * living.length)];
    let a = w.rng.range(0, Math.PI * 2);
    // Whoever keeps running finds that the woods ahead are not empty either.
    if (Math.hypot(p.vx, p.vy) > 60 && w.rng.chance(0.45)) a = Math.atan2(p.vy, p.vx) + w.rng.range(-0.9, 0.9);
    const r = w.rng.range(NEAR, FAR);
    const x = p.x + Math.cos(a) * r;
    // Upright screens reach further up and down than FAR, and not everything should come from the sides.
    const y = p.y + Math.sin(a) * r * (1 + (tallness(p.aspect) - 1) * 0.7);
    if (seen(w, x, y) || circleBlocked(w.level, x, y, WALK_RADIUS)) continue;
    const path = field.distance(x, y);
    if (path === Infinity) continue;
    if (path < 1000) return { x, y };
    fallback = { x, y };
  }
  return fallback;
}

export function rollAffixes(w: World): AffixId[] {
  const pool = w.rng.shuffle([...AFFIX_IDS]);
  return pool.slice(0, w.rng.chance(Math.min(0.8, (w.stage.threat - 2) * 0.1)) ? 2 : 1);
}

function place(w: World, kind: EnemyKind, at: { x: number; y: number }, o: SpawnOptions): number {
  let spot: { x: number; y: number } | null = null;
  for (let i = 0; i < 4 && !spot; i += 1) {
    spot = findSpot(w, at.x, at.y, 0, 60, WALK_RADIUS, 6);
    if (spot && seen(w, spot.x, spot.y)) spot = null;
  }
  const e = spawnEnemy(w, kind, (spot ?? at).x, (spot ?? at).y, o);
  return e ? ENEMIES[kind].cost : 0;
}

/** Buys one group and returns what it cost. `gentle` keeps to the two friendliest kinds. */
export function spawnGroup(w: World, room: number, gentle: boolean): number {
  const at = spawnPoint(w);
  if (!at || room <= 0) return 0;
  const group = gentle ? GROUPS[w.rng.chance(0.75) ? 0 : 1] : pickGroup(w);
  const late = Math.max(0, w.stage.threat - ENEMIES[group.kind].minThreat);
  const crowd = 1 + 0.3 * Math.max(0, w.players.length - 1);
  let count = Math.round(w.rng.int(group.min, group.max) * (1 + late * 0.05) * crowd);
  if (gentle) count = group.kind === 'fox' ? 1 : 3;
  count = Math.min(count, room);
  // The whole group wakes together: it reads better, and flocks need it.
  const awakened = !gentle && w.rng.chance(awakenedChance(w));
  let cost = 0;
  for (let i = 0; i < count; i += 1) cost += place(w, group.kind, at, { awakened });
  if (group.escort) for (let i = 0; i < 2; i += 1) cost += place(w, group.escort, at, { awakened: false });
  return cost * (awakened ? 1.3 : 1);
}

export function spawnElite(w: World): boolean {
  const at = spawnPoint(w);
  if (!at) return false;
  const kinds = GROUPS.filter((g) => {
    const def = ENEMIES[g.kind];
    return g.kind !== 'crow' && g.kind !== 'moth' && w.stage.index >= def.minStage && w.stage.threat >= def.minThreat;
  });
  const kind = kinds.length > 0 ? w.rng.pick(kinds).kind : 'fox';
  return spawnEnemy(w, kind, at.x, at.y, { elite: true, affixes: rollAffixes(w) }) !== null;
}
