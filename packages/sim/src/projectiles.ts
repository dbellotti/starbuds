import { PLAYER_RADIUS, TICK_DT, shotBlocked } from '@starbuds/shared';

import { capBlow, damageEnemy, damagePlayer } from './combat';
import type { Projectile } from './types';
import type { World } from './world';

type Spawn = Pick<Projectile, 'kind' | 'hostile' | 'owner' | 'x' | 'y' | 'vx' | 'vy' | 'radius' | 'damage' | 'ttl'> &
  Partial<Projectile>;

export function spawnProjectile(w: World, spec: Spawn): Projectile {
  const p: Projectile = {
    z: 0, pierce: 0, knockback: 0, collides: true, ghost: false, via: 'primary', hitIds: [], dead: false,
    ...spec, id: w.id()
  };
  w.projectiles.push(p);
  return p;
}

function end(w: World, p: Projectile): void {
  if (p.dead) return;
  p.dead = true;
  p.onEnd?.(w, p);
}

export function stepProjectiles(w: World): void {
  // Index loop: onHit/onEnd may push more projectiles, which start moving next tick.
  const count = w.projectiles.length;
  for (let i = 0; i < count; i += 1) {
    const p = w.projectiles[i];
    if (p.dead) continue;
    p.onStep?.(w, p);
    if (p.dead) continue;
    p.ttl -= TICK_DT;
    p.x += p.vx * TICK_DT;
    p.y += p.vy * TICK_DT;
    if (p.ttl <= 0 || (!p.ghost && shotBlocked(w.level, p.x, p.y))) {
      end(w, p);
      continue;
    }
    if (!p.collides) continue;
    if (p.hostile) {
      const owner = w.enemy(p.owner) ?? null;
      for (const player of w.players) {
        if (player.status !== 'alive' || p.hitIds.includes(player.id)) continue;
        const r = p.radius + PLAYER_RADIUS * 0.8; // a little mercy
        if ((player.x - p.x) ** 2 + (player.y - p.y) ** 2 > r * r) continue;
        p.hitIds.push(player.id);
        damagePlayer(w, player, capBlow(w, player, p.damage), owner, p.x, p.y, p.kind);
        p.onHit?.(w, p, player);
        if (p.pierce-- <= 0) {
          end(w, p);
          break;
        }
      }
    } else {
      for (const e of w.enemiesIn(p.x, p.y, p.radius)) {
        if (p.hitIds.includes(e.id)) continue;
        p.hitIds.push(e.id);
        damageEnemy(w, e, p.damage, {
          source: p.owner, via: p.via, crit: p.crit, knockback: p.knockback, fromX: p.x - p.vx, fromY: p.y - p.vy
        });
        p.onHit?.(w, p, e);
        if (p.pierce-- <= 0) {
          end(w, p);
          break;
        }
      }
    }
  }
}
