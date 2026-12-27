import { BASE_MAGNET, PICKUP_RADIUS, TICK_DT } from '@starbuds/shared';
import type { PickupKind } from '@starbuds/shared';

import { queueDraft } from './drafts';
import { grantXp, healPlayer } from './players';
import type { Pickup, Player } from './types';
import type { World } from './world';

const MAX_PICKUPS = 220;

export function spawnPickup(w: World, kind: PickupKind, x: number, y: number, value: number): void {
  if (w.pickups.length >= MAX_PICKUPS && kind === 'xp') {
    // Never lose XP: fold it into an existing mote.
    const host = w.pickups.find((p) => !p.dead && (p.kind === 'xp' || p.kind === 'xp-big'));
    if (host) {
      host.value += value;
      host.kind = 'xp-big';
      return;
    }
  }
  const a = w.rng.range(0, Math.PI * 2);
  const s = w.rng.range(40, 110);
  w.pickups.push({ id: w.id(), kind, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, value, t: 0, dead: false });
}

function collect(w: World, p: Player, item: Pickup): void {
  item.dead = true;
  w.emit({ type: 'pickup', player: p.id, kind: item.kind, x: item.x, y: item.y });
  switch (item.kind) {
    case 'xp':
    case 'xp-big':
      // Shared so co-op never punishes the friend who hangs back.
      for (const mate of w.players) grantXp(w, mate, item.value);
      break;
    case 'berry':
      if ((p.build.get('snake.harvest.2') ?? 0) > 0) for (const mate of w.livingPlayers()) healPlayer(w, mate, item.value);
      else healPlayer(w, p, item.value);
      break;
    case 'stardust':
      for (const mate of w.players) mate.totals.stardust += item.value;
      break;
    case 'chest':
      for (const mate of w.players) queueDraft(w, mate, 'mutation');
      break;
  }
}

export function stepPickups(w: World): void {
  const living = w.livingPlayers();
  for (const item of w.pickups) {
    if (item.dead) continue;
    item.t += TICK_DT;
    item.vx *= 0.88;
    item.vy *= 0.88;
    if (item.t > 0.35) {
      for (const p of living) {
        const d = Math.hypot(p.x - item.x, p.y - item.y) || 1;
        if (d < PICKUP_RADIUS) {
          collect(w, p, item);
          break;
        }
        // Everything flies in once the stage is won.
        const reach = w.stage.phase === 'cleared' ? Infinity : BASE_MAGNET * p.stats.magnet;
        if (d < reach) {
          const pull = w.stage.phase === 'cleared' ? 620 : 380;
          item.vx = ((p.x - item.x) / d) * pull;
          item.vy = ((p.y - item.y) / d) * pull;
          break;
        }
      }
    }
    item.x += item.vx * TICK_DT;
    item.y += item.vy * TICK_DT;
  }
}
