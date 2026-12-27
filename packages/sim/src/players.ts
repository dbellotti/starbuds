import { CLASSES, TICK_DT, emptyInput, stepMovement } from '@starbuds/shared';

import type { Enemy, HitOptions, Player } from './types';
import type { PlayerSetup, World } from './world';

/** STUB (players workstream). Signatures are the contract; bodies are placeholders. */
export function createPlayer(w: World, setup: PlayerSetup): Player {
  const cls = CLASSES[setup.classId];
  return {
    ...setup, x: w.level.spawn.x, y: w.level.spawn.y, vx: 0, vy: 0, dashT: 0, dashX: 0, dashY: 0, dashHeld: false,
    input: emptyInput(), prev: emptyInput(), aim: 0, status: 'alive', action: 'none', actionT: 0, hp: cls.maxHp,
    shield: 0, shieldT: 0, iframes: 0, level: 1, xp: 0, primaryCd: 0, secondaryCd: 0,
    secondaryCdMax: cls.secondary.cooldown, dashCharges: 1, dashCd: 0, ult: 0, revive: 0, bleedout: 0, winds: 0,
    rerolls: 0, build: new Map(), buildOrder: [], mem: {},
    stats: {
      damage: 1, attackSpeed: 1, cooldown: 1, area: 1, knockback: 1, dashCooldown: 1, magnet: 1, xpGain: 1, luck: 1,
      maxHp: cls.maxHp, moveSpeed: cls.moveSpeed, regen: 0, armor: 0, critChance: 0.05, critDamage: 1.75,
      projectiles: 0, pierce: 0, dashCharges: 1, lifesteal: 0
    },
    totals: { kills: 0, damage: 0, taken: 0, revives: 0, stardust: 0 }
  };
}

export function stepPlayers(w: World): void {
  for (const p of w.players) {
    p.iframes = Math.max(0, p.iframes - TICK_DT);
    if (p.status === 'alive') stepMovement(w.level, p, p.input, p.stats.moveSpeed, true);
  }
}
export function stepOrbitals(_w: World): void {}

export function grantXp(_w: World, _p: Player, _amount: number): void {}
export function healPlayer(_w: World, _p: Player, _amount: number): void {}

/** After a player's hit lands (procs, lifesteal, ult charge). `via: 'proc' | 'dot'` must not proc again. */
export function onPlayerHit(_w: World, _p: Player, _e: Enemy, _dealt: number, _crit: boolean, _o: HitOptions): void {}
export function onPlayerKill(_w: World, _p: Player, _e: Enemy, _o: HitOptions): void {}
/** Returns final damage. `dodged` = the hit met i-frames or a dash (amount is 0). */
export function beforePlayerHurt(
  _w: World, _p: Player, amount: number, _attacker: Enemy | null, _dodged: boolean
): number {
  return amount;
}
/** Return true if something saved the player (Not Today, Immovable, Second Wind); it must set hp itself. */
export function beforePlayerDeath(_w: World, _p: Player): boolean {
  return false;
}
