import type { EnemyKind, FxKind } from '@starbuds/shared';

import type { UiSound } from '../../contracts';

type ClassName = 'hen' | 'frog' | 'bat' | 'snake';
type Ability = 'primary' | 'secondary' | 'ultimate' | 'dash';

export type SfxName =
  | `cast-${ClassName}-${Ability}` | 'cast-frog-heavy'
  | `hit-${ClassName}` | 'hit-crit'
  | 'kill-bird' | 'kill-beast' | 'kill-boar' | 'kill-moth' | 'kill-husk' | 'kill-psi' | 'kill-elite' | 'kill-swarm'
  | `foe-${EnemyKind}` | `fx-${FxKind}` | `ui-${UiSound}`
  | 'hurt' | 'hurt-ally' | 'heal' | 'pickup-xp' | 'pickup-big' | 'pickup-berry' | 'pickup-chest' | 'pickup-stardust'
  | 'level-up' | 'card-taken' | 'downed' | 'revived' | 'died' | 'shard-start' | 'shard-done'
  | 'boss-spawn' | 'boss-phase' | 'boss-dead' | 'rift-open' | 'ping' | 'heartbeat' | 'riser' | 'boss-hit';

export interface SfxInfo {
  /** Peak level, dBFS. */
  level: number;
  /** Higher survives when voices run out. */
  priority: number;
  /** Minimum seconds between two starts. */
  every: number;
  variants: number;
  /** Random pitch, +- semitones. */
  wobble: number;
  /** Recorded in A; transposed to the key of the music. */
  tuned?: boolean;
}

const info = (level: number, priority: number, every: number, variants = 1, wobble = 0.6, tuned = false): SfxInfo => ({ level, priority, every, variants, wobble, tuned });

/** Everything the game can play. Rough order of loudness: boss > you > what you hit > the crowd. */
export const SFX: Record<SfxName, SfxInfo> = {
  'cast-hen-primary': info(-17, 4, 0.05, 3), 'cast-hen-secondary': info(-10, 6, 0.1), 'cast-hen-ultimate': info(-5, 9, 0.3, 1, 0), 'cast-hen-dash': info(-13, 5, 0.1, 2),
  'cast-frog-primary': info(-14, 4, 0.05, 3), 'cast-frog-heavy': info(-10, 5, 0.05, 2), 'cast-frog-secondary': info(-9, 6, 0.1), 'cast-frog-ultimate': info(-5, 9, 0.3, 1, 0), 'cast-frog-dash': info(-13, 5, 0.1, 2),
  'cast-bat-primary': info(-16, 4, 0.05, 3), 'cast-bat-secondary': info(-9, 6, 0.1), 'cast-bat-ultimate': info(-5, 9, 0.3, 1, 0), 'cast-bat-dash': info(-14, 5, 0.08, 2),
  'cast-snake-primary': info(-13, 4, 0.05, 3), 'cast-snake-secondary': info(-9, 6, 0.1), 'cast-snake-ultimate': info(-4, 9, 0.3, 1, 0), 'cast-snake-dash': info(-13, 5, 0.1, 2),
  'hit-hen': info(-14, 3, 0.03, 3, 1), 'hit-frog': info(-10, 3, 0.03, 3, 1), 'hit-bat': info(-13, 3, 0.03, 3, 1), 'hit-snake': info(-10, 3, 0.03, 3, 1), 'hit-crit': info(-8, 5, 0.05, 2, 0.6),
  'kill-bird': info(-12, 4, 0.035, 3, 1.5), 'kill-beast': info(-11, 4, 0.035, 3, 1.5), 'kill-boar': info(-7, 5, 0.05, 2, 1), 'kill-moth': info(-12, 4, 0.035, 2, 1.5),
  'kill-husk': info(-9, 4, 0.04, 2, 1), 'kill-psi': info(-13, 4, 0.05, 2, 1), 'kill-elite': info(-6, 7, 0.1, 1, 0.3, true), 'kill-swarm': info(-6, 6, 0.12, 2, 0.8),
  'foe-crow': info(-20, 1, 0.12, 3, 1.5), 'foe-fox': info(-14, 3, 0.06, 2, 1.2), 'foe-weasel': info(-13, 3, 0.06, 2, 1), 'foe-skunk': info(-14, 3, 0.06, 2, 1),
  'foe-hawk': info(-12, 4, 0.08, 2, 1), 'foe-raccoon': info(-15, 3, 0.06, 2, 1), 'foe-owl': info(-12, 4, 0.08, 2, 0.8), 'foe-boar': info(-10, 5, 0.1, 2, 0.8),
  'foe-moth': info(-14, 4, 0.08, 2, 1), 'foe-husk': info(-13, 3, 0.08, 2, 0.8), 'foe-howler': info(-6, 8, 0.15, 2, 0.5), 'foe-harvester': info(-6, 8, 0.15, 2, 0.5), 'foe-heart': info(-6, 8, 0.15, 2, 0.4),
  'fx-bolt-hit': info(-17, 2, 0.04, 3, 1.5), 'fx-arc': info(-16, 2, 0.045, 3, 1.5), 'fx-thunder': info(-8, 5, 0.07, 2, 0.8), 'fx-egg-burst': info(-8, 6, 0.08, 1, 0.6),
  'fx-meteor-impact': info(-6, 6, 0.06, 3, 1.2), 'fx-slam': info(-8, 5, 0.06, 3, 0.8), 'fx-spear': info(-15, 3, 0.05, 2, 1), 'fx-claw': info(-14, 3, 0.05, 2, 1),
  'fx-dive': info(-10, 5, 0.06, 1, 0.8), 'fx-clone-strike': info(-12, 4, 0.05, 2, 1.2), 'fx-shockwave': info(-9, 5, 0.08, 1, 0.6), 'fx-nova': info(-9, 5, 0.08, 1, 0.6),
  'fx-explosion': info(-7, 5, 0.06, 3, 1), 'fx-feathers': info(-16, 2, 0.08, 2, 1), 'fx-summon': info(-12, 4, 0.1, 1, 0.8), 'fx-blink': info(-15, 3, 0.05, 2, 1.2),
  'fx-howl': info(-7, 7, 0.2, 1, 0.4), 'fx-ward-break': info(-10, 4, 0.06, 2, 0.8), 'fx-taunt': info(-12, 4, 0.1, 1, 0.8), 'fx-boulder-impact': info(-8, 5, 0.06, 3, 1),
  'fx-collapse': info(-3, 8, 0.2, 1, 0.2), 'fx-reflect': info(-12, 4, 0.06, 2, 1), 'fx-stone-ring': info(-11, 4, 0.08, 2, 0.8),
  'ui-hover': info(-27, 2, 0.03, 1, 0.3, true), 'ui-click': info(-19, 5, 0.03, 1, 0.2, true), 'ui-back': info(-19, 5, 0.03, 1, 0.2, true), 'ui-ready': info(-13, 7, 0.1, 1, 0, true),
  'ui-start': info(-9, 8, 0.2, 1, 0, true), 'ui-card': info(-13, 7, 0.05, 1, 0, true), 'ui-card-epic': info(-10, 8, 0.05, 1, 0, true), 'ui-buy': info(-12, 7, 0.05, 1, 0, true), 'ui-error': info(-16, 6, 0.1, 1, 0),
  hurt: info(-6, 9, 0.08, 3, 0.8), 'hurt-ally': info(-16, 3, 0.1, 2, 0.8), heal: info(-19, 3, 0.35, 1, 0, true),
  'pickup-xp': info(-19, 3, 0.03, 1, 0, true), 'pickup-big': info(-15, 4, 0.04, 1, 0, true), 'pickup-berry': info(-13, 6, 0.08, 1, 0, true), 'pickup-chest': info(-8, 8, 0.2, 1, 0, true), 'pickup-stardust': info(-15, 5, 0.05, 1, 0, true),
  'level-up': info(-7, 9, 0.2, 1, 0, true), 'card-taken': info(-12, 7, 0.1, 1, 0, true), downed: info(-5, 10, 0.3, 1, 0, true), revived: info(-8, 9, 0.2, 1, 0, true), died: info(-6, 10, 0.3, 1, 0, true),
  'shard-start': info(-8, 9, 0.3, 1, 0, true), 'shard-done': info(-5, 10, 0.3, 1, 0, true), 'boss-spawn': info(-3, 10, 0.5, 1, 0), 'boss-phase': info(-4, 10, 0.5, 1, 0), 'boss-dead': info(-2, 10, 0.5, 1, 0),
  'rift-open': info(-7, 9, 0.3, 1, 0, true), ping: info(-13, 7, 0.1, 1, 0, true), heartbeat: info(-10, 6, 0.3, 1, 0), riser: info(-16, 8, 0.5, 1, 0), 'boss-hit': info(-5, 9, 0.5, 1, 0)
};
export const SFX_NAMES = Object.keys(SFX) as SfxName[];
