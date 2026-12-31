import { BOSS_KINDS } from './content/enemies';
import type { GameEvent, Snapshot } from './protocol';

/** Half extents of what a client can see (21:9, pitched camera) plus room for a snapshot's worth of motion. */
export const INTEREST_X = 640;
export const INTEREST_Y = 480;

const isBoss = (kind: string): boolean => (BOSS_KINDS as readonly string[]).includes(kind);

/**
 * What the people at one screen need to know about; the first is whose connection it is. Players, bosses and the
 * stage always survive. Once all of them are dead they see around every living player, since their camera may follow
 * any of them. Unknown viewers get everything. `tall`: see `tallness`.
 */
export function cullSnapshot(s: Snapshot, viewerIds: readonly number[], tall = 1): Snapshot {
  const viewers = s.players.filter((p) => viewerIds.includes(p.id));
  if (viewers.length === 0) return s;
  const mine = (id: number): boolean => viewerIds.includes(id);
  const others = s.players.filter((p) => p.status === 'alive');
  const present = viewers.filter((p) => p.status !== 'dead');
  const eyes = present.length > 0 ? present : others.length > 0 ? others : viewers;
  const near = (x: number, y: number, pad = 0): boolean => {
    for (const p of eyes) {
      if (Math.abs(x - p.x) < INTEREST_X + pad && Math.abs(y - p.y) < INTEREST_Y * tall + pad) return true;
    }
    return false;
  };
  return {
    ...s,
    enemies: s.enemies.filter((e) => near(e.x, e.y) || isBoss(e.kind)),
    projectiles: s.projectiles.filter((p) => near(p.x, p.y, p.radius)),
    zones: s.zones.filter((z) => near(z.x, z.y, z.radius + z.length)),
    orbitals: s.orbitals.filter((o) => near(o.x, o.y)),
    pickups: s.pickups.filter((p) => near(p.x, p.y) || p.kind === 'chest'),
    events: condenseEvents(s.events.filter((e) => {
      switch (e.type) {
        case 'hit':
          return mine(e.source) || near(e.x, e.y);
        case 'fx':
          return near(e.x, e.y, e.radius) || near(e.x2, e.y2, e.radius);
        case 'enemy-cast':
          return isBoss(e.kind) || near(e.x, e.y);
        case 'kill':
          return near(e.x, e.y);
        case 'pickup':
          return mine(e.player) || near(e.x, e.y);
        default:
          return true;
      }
    }), present.length > 0 ? present : viewers)
  };
}

/** Per snapshot. Late builds emit hundreds of these a tick; nobody can see more than this at once. */
const MAX_HITS = 34;
const MAX_FX = 30;
const MAX_SMALL = 14;

type Hit = Extract<GameEvent, { type: 'hit' }>;

/**
 * Bounds what one snapshot spends on sparks. Repeated hits by one player on one target become one bigger number
 * (total damage shown stays exact for the hits that are kept), then the nearest and the viewer's own win.
 * Anything that changes what the player knows (kills, hurts, downs, levels, bosses, shards, rifts) always passes.
 */
export function condenseEvents(events: GameEvent[], viewers: ReadonlyArray<{ id: number; x: number; y: number }>): GameEvent[] {
  if (events.length < 24) return events;
  const hits = new Map<string, Hit>();
  const heals = new Map<number, number>();
  const merged: GameEvent[] = [];
  // Backwards, so a merged hit sits where its last blow was: right before the kill it caused.
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const e = events[i];
    if (e.type === 'hit') {
      const key = `${e.target}/${e.source}/${e.crit ? 1 : 0}`;
      const sum = hits.get(key);
      if (sum) sum.amount += e.amount;
      else {
        const copy = { ...e };
        hits.set(key, copy);
        merged.push(copy);
      }
    } else if (e.type === 'heal') {
      const at = heals.get(e.player);
      const old = at === undefined ? undefined : merged[at];
      if (old?.type === 'heal') old.amount += e.amount;
      else {
        heals.set(e.player, merged.length);
        merged.push({ ...e });
      }
    } else merged.push(e);
  }
  merged.reverse();

  const far = (x: number, y: number): number => viewers.reduce((d, v) => Math.min(d, Math.hypot(x - v.x, y - v.y)), Infinity);
  const mine = (id: number): boolean => viewers.some((v) => v.id === id);
  const dropped = new Set<GameEvent>();
  const cap = (max: number, cost: (e: GameEvent) => number | null): void => {
    const scored: Array<{ e: GameEvent; c: number }> = [];
    for (const e of merged) {
      const c = cost(e);
      if (c !== null) scored.push({ e, c });
    }
    if (scored.length <= max) return;
    scored.sort((a, b) => a.c - b.c);
    for (const { e } of scored.slice(max)) dropped.add(e);
  };
  cap(MAX_HITS, (e) => e.type === 'hit' ? far(e.x, e.y) - (mine(e.source) ? 260 : 0) - (e.crit ? 60 : 0) : null);
  // Big things are seen from further away.
  cap(MAX_FX, (e) => e.type === 'fx' ? far(e.x, e.y) - e.radius * 2 - (mine(e.owner) ? 120 : 0) : null);
  cap(MAX_SMALL, (e) => e.type === 'pickup' ? far(e.x, e.y) - (mine(e.player) ? 1000 : 0) : null);
  cap(MAX_SMALL, (e) => e.type === 'enemy-cast' ? far(e.x, e.y) - (isBoss(e.kind) ? 5000 : 0) : null);
  return dropped.size > 0 ? merged.filter((e) => !dropped.has(e)) : merged;
}
