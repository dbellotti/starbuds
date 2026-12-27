import type { AffixId, EnemyKind } from '@starbuds/shared';

import type { Enemy, HitOptions } from './types';
import type { World } from './world';

export interface SpawnOptions {
  awakened?: boolean;
  elite?: boolean;
  affixes?: AffixId[];
  hpScale?: number;
  scale?: number;
}

/** STUB (enemies workstream). Signatures are the contract; bodies are placeholders. */
export function spawnEnemy(_w: World, _kind: EnemyKind, _x: number, _y: number, _o?: SpawnOptions): Enemy | null {
  return null;
}
export function stepEnemies(_w: World): void {}
/** Boar armour, bleed vulnerability (bat.rend.3), owl shields... Returns adjusted damage. */
export function scaleIncoming(_w: World, _e: Enemy, amount: number, _o: HitOptions): number {
  return amount;
}
/** Drops, affix death effects, boss death. Called once, after `dead` is set. */
export function onEnemyDeath(_w: World, _e: Enemy): void {}

/** Helpers the players workstream relies on. */
export function stunEnemy(_e: Enemy, _seconds: number): void {}
export function slowEnemy(_e: Enemy, _fraction: number, _seconds: number): void {}
export function tauntEnemy(_e: Enemy, _playerId: number, _seconds: number): void {}
export function addBleed(_e: Enemy, _dps: number, _seconds: number, _owner: number): void {}
