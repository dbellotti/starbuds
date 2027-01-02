import type { EnemyKind } from '@starbuds/shared';

import type { Rig } from './kit';
import { HEART_PLATES } from './models/bosses';
import { type Animator, type AnimatorFactory, clamp01, flutter, type Motion, pulse, smooth, snap } from './motion';
import type { Pose } from './pose';

function squash(p: Pose, bone: number, k: number): void {
  p.size(bone, 1 - k * 0.5, 1 + k, 1 - k * 0.5);
}

/** Action envelopes every foe shares. */
const env = { wind: 0, strike: 0, tired: 0, dizzy: 0, tremble: 0 };
function envelopes(m: Motion): void {
  env.wind = m.action === 'windup' ? 1 - Math.exp(-m.t * 9) : 0;
  env.strike = m.action === 'attack' ? snap(m.t / 0.1) : 0;
  env.tired = m.action === 'recover' ? smooth(m.t / 0.12) * (1 - smooth((m.t - 0.6) / 0.5)) : 0;
  env.dizzy = m.action === 'stunned' ? smooth(m.t / 0.1) : 0;
  env.tremble = env.wind * Math.sin(m.clock * 55) * clamp01(m.t * 1.6);
}

/** Ghost parts: shards while awakened, crown while elite. */
function menace(rig: Rig): (p: Pose, m: Motion) => void {
  const shards = rig.index('shards');
  const crown = rig.index('crown');
  return (p, m) => {
    const s = m.awakened ? 1 : 0;
    p.size(shards, s, s, s);
    if (s) {
      p.turn(shards, 0, m.clock * 1.3, 0);
      p.move(shards, 0, Math.sin(m.clock * 2.2) * 1.6, 0);
    }
    const c = m.elite ? 1 + Math.sin(m.clock * 4) * 0.05 : 0;
    p.size(crown, c, c, c);
    if (c) p.turn(crown, 0, m.clock * 0.9, 0);
  };
}

interface QuadStyle {
  bounce: number;
  reach: number;
  /** Radians the body tips during a gallop. */
  rock: number;
  crouch: number;
  leap: number;
}

/** Fox, skunk, weasel, tusker, howler: gallop with diagonal legs and a rocking spine. */
function quadruped(style: QuadStyle, extra?: (rig: Rig) => Animator): AnimatorFactory {
  return (rig) => {
    const [body, chest, head, jaw, mane, tail1, tail2, foreR, foreL, hindR, hindL, earR, earL] =
      ['body', 'chest', 'head', 'jaw', 'mane', 'tail1', 'tail2', 'foreR', 'foreL', 'hindR', 'hindL', 'earR', 'earL'].map((n) => rig.index(n));
    const ghosts = menace(rig);
    const more = extra?.(rig);
    return (p, m) => {
      envelopes(m);
      const { wind, strike, tired, dizzy, tremble } = env;
      const run = m.pace * (1 - wind);
      const breathe = Math.sin(m.clock * 3);
      const s = m.stride;
      m.lift = Math.max(0, Math.sin(s)) * style.bounce * run + strike * style.leap * (1 - smooth((m.t - 0.12) / 0.25));
      p.turn(foreR, 0, 0, Math.sin(s) * style.reach * run + strike * 1.1 - wind * 0.35);
      p.turn(foreL, 0, 0, Math.sin(s + 0.7) * style.reach * run + strike * 1.1 - wind * 0.35);
      p.turn(hindR, 0, 0, Math.sin(s + 2.7) * style.reach * run - strike * 1 + wind * 0.3);
      p.turn(hindL, 0, 0, Math.sin(s + 3.4) * style.reach * run - strike * 1 + wind * 0.3);
      const reel = Math.sin(m.clock * 3.3) * dizzy;
      // Knocked silly: legs slide out, belly drops, everything sways. Spent: it hangs its head and heaves.
      p.turn(foreR, -0.45 * dizzy - 0.16 * tired, 0, 0.35 * dizzy);
      p.turn(foreL, 0.45 * dizzy + 0.16 * tired, 0, 0.2 * dizzy);
      p.turn(hindR, -0.4 * dizzy, 0, -0.3 * dizzy);
      p.turn(hindL, 0.4 * dizzy, 0, -0.42 * dizzy);
      p.move(body, -wind * style.crouch * 1.2 + tremble * 0.25, -wind * style.crouch - (tired * 0.7 + dizzy * 0.9) * style.crouch, tremble * 0.2 + reel * 1.2);
      p.turn(body, reel * 0.24, 0, Math.cos(s) * style.rock * run + wind * 0.1 - strike * 0.1);
      squash(p, body, breathe * 0.02 + Math.sin(m.clock * 13) * 0.05 * tired + m.punch.value * 0.35 - wind * 0.08);
      p.size(body, 1 + strike * 0.12, 1, 1);
      p.turn(chest, 0, m.sway.value * -0.15, breathe * 0.015);
      p.turn(head, 0.3 * dizzy + Math.sin(m.clock * 5) * 0.4 * dizzy, Math.sin(m.clock * 0.8) * 0.12 * (1 - run) + Math.cos(m.clock * 5) * 0.4 * dizzy,
        -Math.cos(s) * style.rock * 0.9 * run - wind * 0.3 + strike * 0.25 - tired * (0.4 + Math.sin(m.clock * 13) * 0.07) - dizzy * 0.2 + breathe * 0.02);
      p.turn(jaw, 0, 0, -0.06 - wind * 0.12 - strike * 0.55 - tired * (0.32 + Math.sin(m.clock * 13) * 0.1) - dizzy * 0.35);
      p.turn(mane, 0, 0, m.drag.value * 0.05 + wind * 0.08);
      p.turn(tail1, 0, m.sway.value * 0.6 + Math.sin(m.clock * 3.1) * 0.16, -Math.cos(s) * 0.22 * run + m.drag.value * 0.4 - wind * 0.4 - tired * 0.5 - dizzy * 0.6);
      p.turn(tail2, 0, m.sway.value * 0.6 + Math.sin(m.clock * 3.1 - 1) * 0.2, -Math.cos(s - 0.8) * 0.25 * run - strike * 0.5);
      p.turn(earR, 0, 0, wind * 0.7 + 0.25 * run + m.drag.value * 0.3 + dizzy * 0.5);
      p.turn(earL, 0, 0, wind * 0.7 + 0.25 * run + m.drag.value * 0.3 + dizzy * 0.5);
      more?.(p, m);
      ghosts(p, m);
    };
  };
}

const fox = quadruped({ bounce: 3, reach: 0.95, rock: 0.16, crouch: 2.6, leap: 5 });

const skunk = quadruped({ bounce: 1.4, reach: 0.6, rock: 0.07, crouch: 1.6, leap: 1.5 }, (rig) => {
  const tail1 = rig.index('tail1');
  const tail2 = rig.index('tail2');
  return (p, m) => {
    // The tail is the weapon: it cocks back, then whips over.
    p.turn(tail1, 0, 0, env.wind * 0.9 - env.strike * 0.7);
    p.turn(tail2, 0, 0, env.wind * 0.5 - env.strike * 0.9 + Math.sin(m.clock * 2) * 0.06);
    p.size(tail2, 1 + env.wind * 0.15, 1 + env.wind * 0.15, 1 + env.wind * 0.3);
  };
});

const boar = quadruped({ bounce: 1.8, reach: 0.7, rock: 0.09, crouch: 2.8, leap: 1 }, (rig) => {
  const foreR = rig.index('foreR');
  const head = rig.index('head');
  return (p, m) => {
    // Pawing the ground is the tell.
    if (env.wind > 0) p.turn(foreR, 0, 0, Math.sin(m.t * 15) * 0.6 * env.wind);
    p.turn(head, 0, 0, -env.strike * 0.45);
  };
});

const weasel: AnimatorFactory = (rig) => {
  const base = quadruped({ bounce: 2.4, reach: 0.9, rock: 0.2, crouch: 1.4, leap: 8 })(rig);
  const [body, chest, head, mound, foreR, foreL, hindR, hindL] =
    ['body', 'chest', 'head', 'mound', 'foreR', 'foreL', 'hindR', 'hindL'].map((n) => rig.index(n));
  return (p, m) => {
    base(p, m);
    const b = m.buried;
    p.turn(chest, 0, Math.sin(m.stride) * 0.15 * m.pace, env.strike * 0.7 + env.wind * 0.15);
    p.turn(head, 0, 0, env.strike * -0.3);
    const show = 1 - smooth(b * 1.4);
    for (const bone of [body, foreR, foreL, hindR, hindL]) p.size(bone, show, show, show);
    if (b > 0.01) m.lift = 0;
    const rumble = Math.sin(m.clock * 31) * 0.05 + Math.sin(m.clock * 19) * 0.04;
    // Warning swell just before erupting.
    const swell = m.action === 'windup' ? 0.35 + env.tremble * 0.12 : 0;
    const k = Math.max(b, swell);
    p.size(mound, k * (1 + rumble), k * (1 - rumble * 2 + swell * 0.5), k * (1 + rumble));
    p.turn(mound, Math.sin(m.clock * 23) * 0.05, 0, Math.sin(m.clock * 27) * 0.05);
  };
};

const crow: AnimatorFactory = (rig) => {
  const [body, head, tail, wingR, wingL, tipR, tipL, legR, legL] =
    ['body', 'head', 'tail1', 'wingR', 'wingL', 'tipR', 'tipL', 'legR', 'legL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    // Crows flap-hop: airborne while moving, wings tucked when still.
    const slump = Math.max(env.dizzy, env.tired * 0.6);
    const fly = clamp01(m.pace * 1.6) * (1 - slump);
    const beat = m.clock * 15;
    const flap = Math.sin(beat);
    m.lift = fly * (7 + Math.sin(beat - 1.4) * 1.4 + Math.sin(m.clock * 2.7) * 2.5);
    m.shadow = 1 - fly * 0.2;
    // Out cold, the wings flop open on the ground.
    const fold = (1 - fly) * (1 - slump * 0.8);
    const up = fly * (0.15 + flap * 0.75) + env.wind * 0.6;
    p.turn(wingR, -up - fold * -0.75, -1.05 * fold, 0);
    p.turn(wingL, up + fold * -0.75, 1.05 * fold, 0);
    p.turn(tipR, -fly * Math.sin(beat - 0.9) * 0.55, -1.25 * fold, 0);
    p.turn(tipL, fly * Math.sin(beat - 0.9) * 0.55, 1.25 * fold, 0);
    p.turn(body, m.sway.value * 0.4, 0, -0.12 * fly + env.strike * -0.3 + Math.sin(m.clock * 6) * 0.02 - slump * 0.15);
    p.turn(body, Math.sin(m.clock * 3.3) * 0.22 * env.dizzy, 0, 0);
    p.move(body, 0, -slump * 2.4, 0);
    squash(p, body, m.punch.value * 0.35 + Math.sin(m.clock * (4 + env.tired * 9)) * (0.02 + env.tired * 0.05));
    const peck = Math.max(0, Math.sin(m.clock * 5 + m.seed * 9)) * (1 - fly) * (1 - slump);
    p.turn(head, env.dizzy * (0.35 + Math.sin(m.clock * 5) * 0.45), env.dizzy * Math.cos(m.clock * 5) * 0.4, 0);
    p.turn(head, 0, Math.sin(m.clock * 1.9) * 0.4 * fold, -peck * 0.35 - env.strike * 0.5 - env.tired * 0.35);
    p.turn(tail, 0, m.sway.value * 0.4, m.drag.value * 0.4 + flap * 0.08 * fly);
    p.turn(legR, 0, 0, -1.1 * fly);
    p.turn(legL, 0, 0, -1.3 * fly);
    ghosts(p, m);
  };
};

const hawk: AnimatorFactory = (rig) => {
  const [body, head, tail, wingR, wingL, tipR, tipL, legR, legL] =
    ['body', 'head', 'tail1', 'wingR', 'wingL', 'tipR', 'tipL', 'legR', 'legL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    const diving = m.action === 'attack';
    const grounded = m.action === 'recover' || m.action === 'stunned' ? 1 : 0;
    m.altitude += ((diving ? 0.18 : grounded ? 0.1 : m.action === 'windup' ? 1.25 : 1) - m.altitude) * (1 - Math.exp(-8 * m.dt));
    m.lift = 26 * m.altitude + Math.sin(m.clock * 2) * 1.5 * (1 - grounded);
    m.shadow = 1 - m.altitude * 0.28;
    const beat = m.clock * 5.5;
    const flap = Math.sin(beat) * (diving ? 0 : 1) * (m.action === 'windup' ? 1.6 : 1);
    const tuck = diving ? env.strike : 0;
    p.turn(wingR, -(0.12 + flap * 0.35 + env.wind * 0.3 - grounded * 0.35), -0.85 * tuck, 0);
    p.turn(wingL, 0.12 + flap * 0.35 + env.wind * 0.3 - grounded * 0.35, 0.85 * tuck, 0);
    p.turn(tipR, -(0.1 + Math.sin(beat - 0.8) * 0.35 * (diving ? 0 : 1)), -0.5 * tuck, 0);
    p.turn(tipL, 0.1 + Math.sin(beat - 0.8) * 0.35 * (diving ? 0 : 1), 0.5 * tuck, 0);
    p.turn(body, m.sway.value * 0.6, 0, -0.08 + env.wind * 0.45 - tuck * 0.3 + Math.sin(m.clock * 5) * 0.12 * env.dizzy);
    p.size(body, 1 + tuck * 0.2, 1 - tuck * 0.08, 1);
    squash(p, body, m.punch.value * 0.3);
    p.turn(head, env.dizzy * (0.3 + Math.sin(m.clock * 5) * 0.4), env.dizzy * Math.cos(m.clock * 5) * 0.4, -env.wind * 0.5 + tuck * 0.2 - grounded * 0.2 - env.tired * 0.2);
    // Grounded wings sprawl and drag.
    p.turn(tipR, 0, -0.35 * grounded, 0);
    p.turn(tipL, 0, 0.35 * grounded, 0);
    p.turn(body, env.dizzy * Math.sin(m.clock * 3.3) * 0.16, 0, 0);
    squash(p, body, env.tired * Math.sin(m.clock * 13) * 0.05);
    p.turn(tail, 0, m.sway.value * 0.4, env.wind * -0.5);
    const talons = env.wind + (diving ? 1 : 0);
    p.turn(legR, 0, 0, -0.9 + talons * 1.5);
    p.turn(legL, 0, 0, -0.9 + talons * 1.5);
    ghosts(p, m);
  };
};

const owl: AnimatorFactory = (rig) => {
  const [body, head, wingR, wingL, legR, legL] = ['body', 'head', 'wingR', 'wingL', 'legR', 'legL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    const hush = m.pace;
    const beat = Math.sin(m.clock * 4.6);
    m.lift = hush * (6 + beat * 1.6);
    const spread = 0.04 + hush * (0.75 + beat * 0.45) + env.wind * 1.5 + env.strike * 0.9 + env.tremble * 0.08;
    p.turn(wingR, -spread, 0, env.wind * 0.3);
    p.turn(wingL, spread, 0, env.wind * 0.3);
    squash(p, body, Math.sin(m.clock * 2) * 0.018 + m.punch.value * 0.3 + env.wind * 0.12 - env.strike * 0.14);
    p.turn(body, env.dizzy * Math.sin(m.clock * 3.3) * 0.24, 0, -0.16 * hush + env.wind * 0.14 - env.strike * 0.25 - env.tired * 0.16);
    // Wings hang open when it is spent or seeing stars.
    const slack = env.dizzy * 0.75 + env.tired * 0.4;
    p.turn(wingR, -slack, 0, -slack * 0.3);
    p.turn(wingL, slack, 0, -slack * 0.3);
    squash(p, body, -env.dizzy * 0.08 + env.tired * Math.sin(m.clock * 11) * 0.05);
    // Owls look around in snaps, and tilt.
    const glance = Math.sin(Math.floor(m.clock * 0.9) * 12.9) * (1 - env.wind) * (m.action === 'attack' ? 0 : 1);
    m.look += (glance * 0.8 - m.look) * (1 - Math.exp(-9 * m.dt));
    p.turn(head, m.look * 0.35 + env.dizzy * (0.3 + Math.sin(m.clock * 5) * 0.4), m.look * (1 - env.dizzy) + env.dizzy * Math.cos(m.clock * 5) * 0.5, env.wind * 0.35 - env.strike * 0.4 - env.tired * 0.3);
    p.size(head, 1 + env.strike * 0.08, 1 + env.strike * 0.1, 1 + env.strike * 0.08);
    p.turn(legR, 0, 0, -0.7 * hush);
    p.turn(legL, 0, 0, -0.7 * hush);
    ghosts(p, m);
  };
};

const moth: AnimatorFactory = (rig) => {
  const [body, head, lamp, wingR, wingL, tipR, tipL, earR, earL] =
    ['body', 'head', 'lamp', 'wingR', 'wingL', 'tipR', 'tipL', 'earR', 'earL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    const slump = Math.max(env.dizzy, env.tired * 0.5);
    m.altitude += (1 - slump * 0.8 - m.altitude) * (1 - Math.exp(-9 * m.dt));
    const beat = flutter(m, 12 + env.wind * 22);
    const flap = Math.sin(beat) * (1 - slump * 0.75);
    m.lift = 11 * m.altitude + Math.sin(m.clock * 2.1) * 3 - flap * 0.8 + env.wind * 3;
    m.shadow = 0.85;
    p.turn(wingR, -(0.3 + flap * 0.7 - slump * 0.55), 0, 0);
    p.turn(wingL, 0.3 + flap * 0.7 - slump * 0.55, 0, 0);
    p.turn(tipR, -(0.15 + Math.sin(beat - 0.8) * 0.6), 0, 0);
    p.turn(tipL, 0.15 + Math.sin(beat - 0.8) * 0.6, 0, 0);
    p.turn(body, m.sway.value * 0.4 + Math.sin(m.clock * 1.7) * 0.12, 0, 0.18 - 0.2 * m.pace);
    squash(p, body, m.punch.value * 0.3);
    p.turn(body, env.dizzy * Math.sin(m.clock * 3.3) * 0.35, 0, -slump * 0.2);
    p.turn(head, env.dizzy * Math.sin(m.clock * 5) * 0.6, env.dizzy * Math.cos(m.clock * 5) * 0.4, Math.sin(m.clock * 3) * 0.08 - env.tired * 0.3);
    // Pulsing abdomen; it swells hard before going off.
    const glow = 1 + Math.sin(m.clock * 3.4) * 0.05 + env.wind * (0.35 + clamp01(m.t) * 0.35 + Math.sin(m.t * 40) * 0.12);
    p.size(lamp, 0.5 + glow * 0.5, glow, glow);
    p.turn(earR, flap * 0.08, 0, m.drag.value * 0.4);
    p.turn(earL, flap * 0.08, 0, m.drag.value * 0.4);
    ghosts(p, m);
  };
};

const raccoon: AnimatorFactory = (rig) => {
  const [body, head, sack, armR, armL, legR, legL, tail1, tail2, earR, earL] =
    ['body', 'head', 'sack', 'armR', 'armL', 'legR', 'legL', 'tail1', 'tail2', 'earR', 'earL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    const step = Math.sin(m.stride);
    const run = m.pace;
    const breathe = Math.sin(m.clock * 2.4);
    m.lift = Math.abs(step) * 1.8 * run;
    p.turn(legR, 0, 0, step * 0.8 * run);
    p.turn(legL, 0, 0, -step * 0.8 * run);
    p.turn(body, step * 0.12 * run, -env.wind * 0.6 + env.strike * 0.5, -0.1 * run + env.wind * 0.2 - env.strike * 0.3 - env.tired * 0.3);
    p.turn(body, env.dizzy * Math.sin(m.clock * 3.3) * 0.26, 0, env.dizzy * -0.08);
    squash(p, body, breathe * 0.02 + env.tired * Math.sin(m.clock * 12) * 0.05 + m.punch.value * 0.3 - env.wind * 0.05 - env.dizzy * 0.08);
    p.turn(head, env.dizzy * (0.3 + Math.sin(m.clock * 5) * 0.45), env.dizzy * Math.cos(m.clock * 5) * 0.45 + env.wind * 0.5 - env.strike * 0.4 + Math.sin(m.clock * 1.1) * 0.15 * (1 - run), breathe * 0.03 - env.tired * 0.2);
    p.turn(sack, step * 0.1 * run, 0, m.drag.value * 0.2 + Math.abs(step) * 0.12 * run);
    p.turn(armR, 0, 0, env.wind * 2.7 + env.strike * 0.5 + breathe * 0.05 + env.tremble * 0.1 - env.dizzy * 0.9 - env.tired * 0.5);
    // The lid sags out of the way: this is the opening.
    p.turn(armL, env.dizzy * 0.5, env.wind * 0.35 + env.dizzy * 0.7, 0.12 * breathe - env.tired * 0.6 - env.dizzy * 0.8);
    p.turn(tail1, 0, m.sway.value * 0.5 + Math.sin(m.clock * 2.3) * 0.25, 0.1);
    p.turn(tail2, 0, Math.sin(m.clock * 2.3 - 1) * 0.35, Math.sin(m.clock * 1.7) * 0.15);
    p.turn(earR, 0, 0, m.drag.value * 0.3 + env.wind * 0.4);
    p.turn(earL, 0, 0, m.drag.value * 0.3 + env.wind * 0.4);
    ghosts(p, m);
  };
};

const husk: AnimatorFactory = (rig) => {
  const [body, head, armR, armL] = ['body', 'head', 'armR', 'armL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    // Pogo gait on one pole; plants itself to fire, spinning.
    const hop = Math.abs(Math.sin(m.stride * 0.8));
    m.lift = hop * 7 * m.pace;
    const creak = Math.sin(m.clock * 1.5);
    const planted = Math.max(env.wind, m.action === 'attack' ? 1 : 0);
    p.move(body, 0, -planted * 3, 0);
    p.turn(body, creak * 0.07 + m.sway.value * 0.2 + env.dizzy * Math.sin(m.clock * 4) * 0.32, 0, -0.14 * m.pace + Math.sin(m.clock * 1.1) * 0.04);
    squash(p, body, m.punch.value * 0.3 + (hop - 0.5) * 0.08 * m.pace);
    p.turn(head, creak * -0.12 + 0.12 + env.dizzy * 0.45, env.dizzy * Math.sin(m.clock * 4) * 0.5 + Math.sin(m.clock * 0.7) * 0.3 * (1 - planted), env.wind * 0.3 - env.tired * 0.14 + env.tremble * 0.05);
    const up = env.wind * 0.75 + (m.action === 'attack' ? 0.35 + Math.sin(m.t * 14) * 0.3 : 0) - env.tired * 0.7 - env.dizzy * 1.05;
    p.turn(armR, -up + creak * 0.1, Math.sin(m.stride) * 0.2 * m.pace, 0);
    p.turn(armL, up + creak * 0.1, -Math.sin(m.stride) * 0.2 * m.pace, 0);
    ghosts(p, m);
  };
};

const howler = quadruped({ bounce: 5, reach: 0.8, rock: 0.13, crouch: 6, leap: 12 }, (rig) => {
  const [head, jaw, chest] = ['head', 'jaw', 'chest'].map((n) => rig.index(n));
  return (p, m) => {
    // Pounces crouch for about half a second; anything longer is a howl.
    if (m.action !== 'windup') return;
    const howl = smooth((m.t - 0.5) / 0.18);
    p.turn(chest, 0, 0, howl * 0.22);
    p.turn(head, 0, 0, howl * 1.05);
    p.turn(jaw, 0, 0, -howl * (0.4 + Math.sin(m.clock * 24) * 0.05));
  };
});

const harvester: AnimatorFactory = (rig) => {
  const [body, header, reel, wheelR, wheelL, rearR, rearL] = ['body', 'header', 'reel', 'wheelR', 'wheelL', 'rearR', 'rearL'].map((n) => rig.index(n));
  const ghosts = menace(rig);
  return (p, m) => {
    envelopes(m);
    const fury = m.awakened ? 1.5 : 1;
    const idle = Math.sin(m.clock * 38) * 0.12;
    p.move(body, env.tremble * 0.5 - env.wind * 4, idle + Math.abs(Math.sin(m.stride * 1.3)) * 1.2 * m.pace, env.tremble * 0.4);
    p.turn(body, Math.sin(m.stride) * 0.025 * m.pace + env.dizzy * Math.sin(m.clock * 3) * 0.05, 0, env.wind * 0.1 - env.strike * 0.06 - env.tired * 0.03);
    squash(p, body, m.punch.value * 0.08);
    p.turn(header, 0, 0, env.wind * 0.3 - env.strike * 0.12 + Math.sin(m.clock * 2) * 0.02);
    m.spin += (2.2 + env.wind * 16 + (m.action === 'attack' ? 22 : 0) + m.pace * 5) * fury * m.dt;
    p.turn(reel, 0, 0, -m.spin);
    const roll = -m.stride * 0.8;
    p.turn(wheelR, 0, 0, roll);
    p.turn(wheelL, 0, 0, roll);
    p.turn(rearR, 0, 0, roll * 1.5);
    p.turn(rearL, 0, 0, roll * 1.5);
    ghosts(p, m);
  };
};

const heart: AnimatorFactory = (rig) => {
  const core = rig.index('core');
  const eyeBone = rig.index('eye');
  const iris = rig.index('iris');
  const plates = Array.from({ length: HEART_PLATES }, (_, i) => rig.index(`plate${i}`));
  const directions = plates.map((b) => {
    const [x, y, z] = rig.bones[b].pivot;
    const d = Math.hypot(x, y - 46, z) || 1;
    return [x / d, (y - 46) / d, z / d] as const;
  });
  return (p, m) => {
    envelopes(m);
    const rate = 1 + m.phase * 0.45;
    // Lub-dub.
    const c = (m.clock * rate) % 1.25;
    const thump = pulse(c, 0.07, 0.22) + 0.6 * pulse(c - 0.24, 0.06, 0.3);
    const swell = thump * 0.035 + env.wind * 0.06 - env.strike * 0.05 + m.punch.value * 0.06;
    m.lift = 0;
    p.move(core, 0, 6 + Math.sin(m.clock * 1.1) * 2.5, 0);
    p.turn(core, Math.sin(m.clock * 0.7) * 0.05, 0, 0.34 + Math.sin(m.clock * 0.9) * 0.05 + env.wind * 0.12);
    p.size(core, 1 + swell, 1 + swell, 1 + swell);
    const squint = 1 - env.wind * 0.35 - (Math.sin(m.clock * 0.8 + m.seed) > 0.985 ? 0.8 : 0);
    p.size(iris, 1, squint * (1 + env.strike * 0.3), 1 + env.strike * 0.3);
    p.move(iris, 0, Math.sin(m.clock * 1.3) * 0.8, Math.sin(m.clock * 0.9) * 2.4);
    p.move(eyeBone, thump * 0.8, 0, 0);
    // Slabs breathe outward with the beat; every phase sheds a third of them.
    m.shed += (m.phase - m.shed) * (1 - Math.exp(-1.6 * m.dt));
    for (let i = 0; i < plates.length; i++) {
      const [dx, dy, dz] = directions[i];
      const gone = smooth((m.shed - (i % 3) - 0.05) * 1.4);
      const out = 2 + thump * 2.6 + env.wind * 7 + m.phase * 3 + Math.sin(m.clock * 1.6 + i * 1.7) * 1.4 + gone * 90;
      p.move(plates[i], dx * out, dy * out - gone * gone * 60, dz * out);
      p.turn(plates[i], Math.sin(m.clock * 0.9 + i) * 0.06 + gone * 4, Math.sin(m.clock * 0.8 + i * 2) * 0.06, gone * 5);
      const k = 1 - smooth((gone - 0.55) / 0.45);
      p.size(plates[i], k, k, k);
    }
  };
};

export const FOE_ANIMATORS: Record<EnemyKind, AnimatorFactory> = {
  crow, fox, weasel, skunk, hawk, raccoon, owl, boar, moth, husk, howler, harvester, heart
};
