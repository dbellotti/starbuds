import { TICK_DT } from '@starbuds/shared';
import type { OrbitalKind } from '@starbuds/shared';

import { damageEnemy } from '../combat';
import type { Orbital, Player } from '../types';
import type { World } from '../world';
import { area, attackRate, has, power, stacks } from './common';
import { fireBolt } from './hen';
import { boulderDamage } from './procs';

const REHIT = 0.6;
const RING: Record<OrbitalKind, { r: number; spin: number; body: number }> = {
  chick: { r: 34, spin: 1.7, body: 7 },
  boulder: { r: 56, spin: 2.9, body: 14 },
  satellite: { r: 76, spin: -3.4, body: 11 }
};

function wanted(p: Player, kind: OrbitalKind): number {
  if (kind === 'satellite') return stacks(p, 'satellite');
  if (kind === 'boulder') return has(p, 'snake.gravity.3') ? 2 : 0;
  if (!has(p, 'hen.brood.1')) return 0;
  return 1 + (has(p, 'hen.brood.2') ? 1 : 0) + (has(p, 'hen.brood.5') ? 2 : 0);
}

const KINDS = Object.keys(RING) as OrbitalKind[];

export function stepOrbitals(w: World): void {
  for (const p of w.players) {
    for (const kind of KINDS) {
      const want = p.status === 'dead' ? 0 : wanted(p, kind);
      let have = 0;
      for (const o of w.orbitals) {
        if (o.owner !== p.id || o.kind !== kind || o.dead) continue;
        if (have >= want) o.dead = true;
        else {
          place(w, p, o, have, want);
          if (p.status === 'alive') work(w, p, o);
          have += 1;
        }
      }
      for (; have < want; have += 1) {
        const o: Orbital = { id: w.id(), kind, owner: p.id, x: p.x, y: p.y, mem: { cd: have * 0.2 }, dead: false };
        place(w, p, o, have, want);
        w.orbitals.push(o);
      }
    }
  }
}

function place(w: World, p: Player, o: Orbital, index: number, count: number): void {
  const ring = RING[o.kind];
  const a = w.time * ring.spin + (index / count) * Math.PI * 2;
  o.x = p.x + Math.cos(a) * ring.r;
  o.y = p.y + Math.sin(a) * ring.r;
}

function work(w: World, p: Player, o: Orbital): void {
  if (o.kind !== 'chick') {
    const damage = o.kind === 'boulder' ? boulderDamage(p) : 20 * power(p);
    for (const e of w.enemiesIn(o.x, o.y, RING[o.kind].body * area(p))) {
      const key = `hit${o.kind}${o.id}`;
      if ((e.mem[key] ?? -9) > w.time - REHIT) continue;
      e.mem[key] = w.time;
      if (o.kind === 'boulder') w.fx('boulder-impact', o.x, o.y, 14, p.id);
      damageEnemy(w, e, damage, { source: p.id, via: 'proc', knockback: 110 });
    }
    return;
  }
  o.mem.block = Math.max(0, (o.mem.block ?? 0) - TICK_DT);
  if (o.mem.block <= 0 && has(p, 'hen.brood.3')) block(w, p, o);
  o.mem.cd -= TICK_DT * attackRate(p);
  if (o.mem.cd > 0) return;
  const e = w.nearestEnemy(o.x, o.y, 250);
  if (!e) {
    o.mem.cd = 0;
    return;
  }
  o.mem.cd += 0.7;
  fireBolt(w, p, o.x, o.y, Math.atan2(e.y - o.y, e.x - o.x), 0.8, true);
}

/** Hard Boiled: a ready chick throws itself in front of anything about to reach the hen. */
function block(w: World, p: Player, o: Orbital): void {
  for (const shot of w.projectiles) {
    if (!shot.hostile || shot.dead || !shot.collides) continue;
    const reach = 44 + shot.radius;
    if ((shot.x - p.x) ** 2 + (shot.y - p.y) ** 2 > reach * reach) continue;
    shot.dead = true;
    o.mem.block = 6;
    w.fx('feathers', shot.x, shot.y, 18, p.id);
    return;
  }
}
