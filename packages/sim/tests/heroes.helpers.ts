import { TILE_SIZE, Tile } from '@starbuds/shared';
import type { ClassId, LevelData, PlayerInput } from '@starbuds/shared';

import { takeCard } from '../src/drafts';
import { stepEnemies } from '../src/enemies';
import { stepPickups } from '../src/pickups';
import { stepOrbitals, stepPlayers } from '../src/players';
import { spawnProjectile } from '../src/projectiles';
import { stepProjectiles } from '../src/projectiles';
import type { Enemy, Player, Projectile } from '../src/types';
import { World } from '../src/world';
import { stepZones } from '../src/zones';

export const CENTER = 800;

function openField(): LevelData {
  const size = Math.ceil((CENTER * 2) / TILE_SIZE);
  const tiles = new Array<number>(size * size).fill(Tile.ground);
  return {
    seed: 1, stage: 0, biome: 'farm', width: size, height: size, tiles, props: [], spawn: { x: CENTER, y: CENTER },
    shards: [], bossArena: { x: 200, y: 200 }
  } as LevelData;
}

export interface Arena {
  w: World;
  p: Player;
  tick: (n?: number) => void;
  seconds: (s: number) => void;
  input: (i: Partial<PlayerInput>) => void;
  dummy: (dx: number, dy: number, o?: Partial<Enemy>) => Enemy;
  /** Ticks the button down for one tick, then releases it. */
  press: (button: 'primary' | 'secondary' | 'dash' | 'ultimate') => void;
  shoot: (dx: number, dy: number, vx: number, vy: number, damage?: number) => Projectile;
}

export interface ArenaOptions {
  cards?: string[];
  solo?: boolean;
  seed?: number;
  ranks?: Record<string, number>;
  mates?: ClassId[];
  /** Also run the enemy system (bleeds, knockback). */
  ai?: boolean;
  /** Keep the natural 5% crit chance. */
  crits?: boolean;
}

/** An open field with a hero, where time only passes for the systems under test. */
export function arena(classId: ClassId, o: ArenaOptions = {}): Arena {
  const w = new World({
    seed: o.seed ?? 7, night: 1, solo: o.solo ?? false,
    players: [classId, ...(o.mates ?? [])].map((c, i) => ({ id: i + 1, name: c, classId: c, ranks: i === 0 ? o.ranks ?? {} : {} }))
  });
  w.level = openField();
  w.levelVersion += 1;
  w.enemies = [];
  w.zones = [];
  w.pickups = [];
  w.projectiles = [];
  const p = w.players[0];
  for (const [i, mate] of w.players.entries()) {
    mate.x = CENTER;
    mate.y = CENTER + i * 400;
    mate.input = { ...mate.input, ax: mate.x + 100, ay: mate.y };
  }
  for (const id of o.cards ?? []) takeCard(w, p, id);
  if (!o.crits) p.stats.critChance = 0;
  w.takeEvents();

  const grid = w as unknown as { rebuildGrid(): void };
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i += 1) {
      w.tick += 1;
      w.time += 1 / 30;
      grid.rebuildGrid();
      stepPlayers(w);
      stepOrbitals(w);
      if (o.ai) stepEnemies(w);
      stepProjectiles(w);
      stepZones(w);
      stepPickups(w);
      w.enemies = w.enemies.filter((e) => !e.dead);
      w.projectiles = w.projectiles.filter((s) => !s.dead);
      w.zones = w.zones.filter((z) => !z.dead);
      w.pickups = w.pickups.filter((x) => !x.dead);
      for (const q of w.players) q.prev = q.input;
    }
  };
  const input = (i: Partial<PlayerInput>): void => {
    p.input = { ...p.input, seq: p.input.seq + 1, ...i };
  };
  return {
    w, p, tick, input,
    seconds: (s) => tick(Math.round(s * 30)),
    press: (button) => {
      input({ [button]: true });
      tick();
      input({ [button]: false });
    },
    dummy: (dx, dy, extra = {}) => {
      const e: Enemy = {
        id: w.id(), kind: 'fox', x: p.x + dx, y: p.y + dy, vx: 0, vy: 0, kx: 0, ky: 0, aim: 0, radius: 12, scale: 1,
        hp: 1e6, maxHp: 1e6, shield: 0, maxShield: 0, damage: 10, speed: 0, action: 'idle', actionT: 0,
        awakened: false, elite: false, boss: false, affixes: [], phase: 0, targetId: 0, slow: 0, slowT: 0, stunT: 0,
        sinceHurt: 0, bleeds: [], tauntedBy: 0, tauntT: 0, hitBy: [], mem: {}, dead: false, ...extra
      };
      w.enemies.push(e);
      return e;
    },
    shoot: (dx, dy, vx, vy, damage = 10) =>
      spawnProjectile(w, {
        kind: 'junk', hostile: true, owner: 0, x: p.x + dx, y: p.y + dy, vx, vy, radius: 6, damage, ttl: 4
      })
  };
}

export const lost = (e: Enemy): number => e.maxHp - e.hp;

export function near(actual: number, expected: number, tolerance = 0.02, label = ''): void {
  if (Math.abs(actual - expected) > Math.abs(expected) * tolerance + 1e-6) {
    throw new Error(`${label} expected about ${expected}, got ${actual}`);
  }
}
