import type { ClassId, EnemySnap, PlayerInput } from '@starbuds/shared';
import { ENEMIES } from '@starbuds/shared';

import type { InputDevice, RenderFrame } from '../contracts';

/** How far each hero's basic attack is worth throwing, from body to body. */
const REACH: Record<ClassId, number> = { hen: 270, frog: 66, bat: 135, snake: 215 };
/** Looks a little past its reach, so the aim is already there when they arrive. */
const NOTICE = 90;
/** The current target must be beaten by this much, or the aim would flicker between two equals. */
const LOYALTY = 30;
/** Frames outnumber sent inputs: the mouse keeps the aim this long after a skill, so that it is sure to be in the one that casts it. */
const HAND_MS = 120;

/**
 * Aims and attacks for players who asked for it (Auto attack) or have nothing to aim with: keyboard alone, or a
 * pad with the right stick at rest, or thumbs on glass. Never overrides a hand that is aiming, with one exception:
 * a mouse always points somewhere, so with Auto attack on it only aims skills and dashes.
 */
export class Assist {
  private target = 0;
  private handUntil = -Infinity;

  apply(
    input: PlayerInput, view: RenderFrame, device: InputDevice, pointing: boolean, autoFire: boolean, classId: ClassId, now = performance.now()
  ): void {
    let aiming = pointing;
    if (pointing && autoFire && device === 'kbm') {
      if (input.secondary || input.ultimate || input.dash) this.handUntil = now + HAND_MS;
      aiming = now < this.handUntil;
    }
    const attacking = input.primary || input.secondary || input.ultimate;
    if (!autoFire && (aiming || !attacking)) return;
    const { snapshot, localId } = view;
    const me = snapshot.players.find((p) => p.id === localId);
    if (!me || me.status !== 'alive') return;
    const reach = REACH[classId];
    const foe = this.pick(snapshot.enemies, me.x, me.y, reach + NOTICE);
    if (!foe) {
      // Nobody about: face the way you walk rather than wherever a resting mouse was left.
      if (!aiming && device === 'kbm' && (input.mx !== 0 || input.my !== 0)) {
        input.ax = me.x + input.mx * 120;
        input.ay = me.y + input.my * 120;
      }
      return;
    }
    if (!aiming) {
      input.ax = foe.x;
      input.ay = foe.y;
    }
    if (autoFire && gap(foe, me.x, me.y) < reach) input.primary = true;
  }

  private pick(enemies: readonly EnemySnap[], x: number, y: number, range: number): EnemySnap | null {
    let best: EnemySnap | null = null;
    let bestScore = range;
    for (const e of enemies) {
      if (e.action === 'hidden') continue;
      const score = gap(e, x, y) - (e.id === this.target ? LOYALTY : 0);
      if (score >= bestScore) continue;
      bestScore = score;
      best = e;
    }
    this.target = best?.id ?? 0;
    return best;
  }
}

const gap = (e: EnemySnap, x: number, y: number): number => Math.hypot(e.x - x, e.y - y) - ENEMIES[e.kind].radius * e.scale;
