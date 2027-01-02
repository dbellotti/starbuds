import type { EnemyAction, PlayerAction } from '@starbuds/shared';

import type { Rig } from './kit';
import type { Pose } from './pose';

/** Underdamped follower used for tails, ears, wings and cloth. */
export class Spring {
  value = 0;
  private velocity = 0;
  constructor(private readonly stiffness: number, private readonly damping: number) {}
  step(target: number, dt: number): number {
    this.velocity += ((target - this.value) * this.stiffness - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
  kick(v: number): void {
    this.velocity += v;
  }
  reset(): void {
    this.value = this.velocity = 0;
  }
}

/** Everything an animator may read, plus the few outputs it may write. One per visible creature, pooled. */
export class Motion {
  id = 0;
  x = 0;
  z = 0;
  yaw = 0;
  seed = 0;
  clock = 0;
  /** Smoothed speed / nominal speed. */
  pace = 0;
  /** Walk phase, radians. */
  stride = 0;
  /** Wing phase, radians, for wings whose rate varies. See `flutter`. */
  beat = 0;
  action: PlayerAction | EnemyAction = 'none';
  t = 0;
  combo = 0;
  /** A cast event already set `combo` for the swing that is about to start. */
  comboKnown = false;
  /** Yaw rate lag: positive when turning left makes the tail trail right. */
  readonly sway = new Spring(120, 11);
  /** Forward acceleration lag. */
  readonly drag = new Spring(140, 12);
  /** Squash impulse after being hit. */
  readonly punch = new Spring(420, 20);
  flash = 0;
  /** 1 on spawn, eases to 0. */
  dissolve = 1;
  fallen = 0;
  buried = 0;
  /** Head yaw towards the aim, relative to the body. */
  look = 0;
  hp = 1;
  ghostHp = 1;
  sinceHurt = 99;
  sinceAttack = 99;
  /** Hitstop: seconds this body stays frozen where it was struck, then how far behind the truth that left it. */
  hold = 0;
  sinceHold = 99;
  slipX = 0;
  slipZ = 0;
  phase = 0;
  awakened = false;
  elite = false;
  /** Seconds since the previous frame. */
  dt = 0;
  /** Kind-specific integrators: hawk height, harvester reel angle, heart shell progress. */
  altitude = 1;
  spin = 0;
  shed = 0;
  reviving = 0;
  gone = false;
  seen = 0;
  prevSpeed = 0;
  /** Outputs. */
  lift = 0;
  shadow = 1;

  start(id: number, x: number, z: number, yaw: number): void {
    this.id = id;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.seed = ((id * 0.61803398875) % 1 + 1) % 1;
    this.clock = this.seed * 20;
    this.stride = this.beat = this.seed * 6.28;
    this.pace = this.t = this.combo = this.flash = this.fallen = this.buried = this.look = this.phase = 0;
    this.lift = this.prevSpeed = this.reviving = 0;
    this.action = 'none';
    this.dissolve = this.hp = this.ghostHp = this.shadow = 1;
    this.sinceHurt = this.sinceAttack = this.sinceHold = 99;
    this.hold = this.slipX = this.slipZ = 0;
    this.gone = this.awakened = this.elite = this.comboKnown = false;
    this.altitude = 1;
    this.spin = this.shed = 0;
    this.sway.reset();
    this.drag.reset();
    this.punch.reset();
  }
}

export type Animator = (p: Pose, m: Motion) => void;
export type AnimatorFactory = (rig: Rig) => Animator;

export const TAU = Math.PI * 2;
/**
 * Advances the wing phase at `rate` radians per second. Never write `clock * rate` when the rate changes: the clock is
 * large, so the smallest change of rate throws the wings to a random point of the beat.
 */
export const flutter = (m: Motion, rate: number): number => (m.beat = (m.beat + rate * m.dt) % TAU);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Rises over `up`, falls over `down`. */
export const pulse = (t: number, up: number, down: number) =>
  t < 0 ? 0 : t < up ? smooth(t / up) : 1 - smooth((t - up) / down);
/** 0 -> 1 eased with overshoot, for snappy strikes. */
export const snap = (v: number) => {
  const t = clamp01(v) - 1;
  return 1 + t * t * (2.7 * t + 1.7);
};
export function wrapAngle(a: number): number {
  return a - Math.round(a / TAU) * TAU;
}
