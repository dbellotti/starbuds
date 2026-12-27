import { BOSS_KINDS } from './content/enemies';
import type { GameEvent, Snapshot } from './protocol';

/** Half extents of what a client can see (21:9, pitched camera) plus room for a snapshot's worth of motion. */
export const INTEREST_X = 640;
export const INTEREST_Y = 480;

const isBoss = (kind: string): boolean => (BOSS_KINDS as readonly string[]).includes(kind);

/**
 * What `viewerId` needs to know about. Players, bosses and the stage always survive. The dead see around every
 * living player, since their camera may follow any of them. Unknown viewers get everything.
 */
export function cullSnapshot(s: Snapshot, viewerId: number): Snapshot {
  const viewer = s.players.find((p) => p.id === viewerId);
  if (!viewer) return s;
  const others = s.players.filter((p) => p.status === 'alive');
  const eyes = viewer.status === 'dead' && others.length > 0 ? others : [viewer];
  const near = (x: number, y: number, pad = 0): boolean => {
    for (const p of eyes) {
      if (Math.abs(x - p.x) < INTEREST_X + pad && Math.abs(y - p.y) < INTEREST_Y + pad) return true;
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
          return e.source === viewerId || near(e.x, e.y);
        case 'fx':
          return near(e.x, e.y, e.radius) || near(e.x2, e.y2, e.radius);
        case 'enemy-cast':
          return isBoss(e.kind) || near(e.x, e.y);
        case 'kill':
          return near(e.x, e.y);
        case 'pickup':
          return e.player === viewerId || near(e.x, e.y);
        default:
          return true;
      }
    }), viewer)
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
export function condenseEvents(events: GameEvent[], viewer: { id: number; x: number; y: number }): GameEvent[] {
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

  const far = (x: number, y: number): number => Math.hypot(x - viewer.x, y - viewer.y);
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
  cap(MAX_HITS, (e) => e.type === 'hit' ? far(e.x, e.y) - (e.source === viewer.id ? 260 : 0) - (e.crit ? 60 : 0) : null);
  // Big things are seen from further away.
  cap(MAX_FX, (e) => e.type === 'fx' ? far(e.x, e.y) - e.radius * 2 - (e.owner === viewer.id ? 120 : 0) : null);
  cap(MAX_SMALL, (e) => e.type === 'pickup' ? far(e.x, e.y) - (e.player === viewer.id ? 1000 : 0) : null);
  cap(MAX_SMALL, (e) => e.type === 'enemy-cast' ? far(e.x, e.y) - (isBoss(e.kind) ? 5000 : 0) : null);
  return dropped.size > 0 ? merged.filter((e) => !dropped.has(e)) : merged;
}
