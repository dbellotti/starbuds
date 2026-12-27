import type { World } from './world';

/** STUB (enemies workstream). Called by loadStage after the level and StageState exist. Repositions players too. */
export function startStage(_w: World): void {}
/** Threat, spawning, shards, boss, rift, revives-at-next-stage, victory and defeat. */
export function stepDirector(_w: World): void {}
