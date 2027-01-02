import type { ClassId } from '@starbuds/shared';

import { type AnimatorFactory, clamp01, flutter, lerp, type Motion, pulse, smooth, snap, TAU } from './motion';
import type { Pose } from './pose';

/** Body-wide squash that keeps volume. k > 0 stretches upward. */
function squash(p: Pose, bone: number, k: number): void {
  p.size(bone, 1 - k * 0.5, 1 + k, 1 - k * 0.5);
}

/** Heroes topple onto their side when downed and struggle a little while being revived. */
function collapse(p: Pose, m: Motion): void {
  if (m.fallen <= 0) return;
  const k = smooth(m.fallen);
  const struggle = Math.sin(m.clock * 13) * 0.05 * m.reviving;
  p.turn(0, -k * (1.3 + Math.sin(m.clock * 2.2) * 0.03 + struggle), 0, 0);
  // Rolling swings the body sideways; slide it back over its own shadow.
  p.move(0, 0, 0, k * 12);
  m.lift = lerp(m.lift, 6 + m.reviving * 2, k);
}

const hen: AnimatorFactory = (rig) => {
  const [body, head, comb, tail, sash, flame, wingR, wingL, legR, legL] =
    ['body', 'head', 'comb', 'tail', 'sash', 'flame', 'wingR', 'wingL', 'legR', 'legL'].map((n) => rig.index(n));
  return (p, m) => {
    const breathe = Math.sin(m.clock * 2.6);
    const step = Math.sin(m.stride);
    const run = m.pace;
    const awake = 1 - m.fallen;
    m.lift = Math.abs(step) * 2.6 * run;
    p.turn(legR, 0, 0, step * 0.85 * run);
    p.turn(legL, 0, 0, -step * 0.85 * run);
    p.move(legR, 0, Math.max(0, Math.cos(m.stride)) * 2.4 * run, 0);
    p.move(legL, 0, Math.max(0, -Math.cos(m.stride)) * 2.4 * run, 0);
    p.turn(body, step * 0.1 * run, 0, -0.13 * run + m.drag.value * 0.12);
    squash(p, body, breathe * 0.018 + m.punch.value * 0.3 + Math.abs(step) * 0.05 * run);
    // The strut: the head holds still in space, then snaps forward.
    p.move(head, Math.sin(m.stride * 2) * 1.5 * run, breathe * 0.25, 0);
    p.turn(head, m.sway.value * 0.1, m.look * 0.8, 0.1 * run + Math.sin(m.clock * 0.9) * 0.04);
    p.turn(comb, m.sway.value * 0.35, 0, -m.drag.value * 0.5 + Math.sin(m.stride * 2) * 0.14 * run);
    p.turn(tail, 0, m.sway.value * 0.5, m.drag.value * 0.4 + breathe * 0.04 + Math.abs(step) * 0.12 * run);
    p.turn(sash, m.sway.value * 0.6, 0, -0.5 * run - m.drag.value * 0.7 + Math.sin(m.clock * 5) * 0.08);
    let spread = 0.05 + breathe * 0.02 + Math.abs(step) * 0.2 * run + (m.fallen > 0 ? 0.5 * m.fallen : 0);
    let reach = 0;
    let burn = 0.8 + Math.sin(m.clock * 9) * 0.1;
    if (m.action === 'primary') {
      const k = pulse(m.t, 0.05, 0.24);
      const right = m.combo % 2 === 0;
      p.turn(right ? wingR : wingL, right ? -0.7 * k : 0.7 * k, right ? 0.5 * k : -0.5 * k, 1.5 * k);
      p.turn(body, 0, right ? 0.22 * k : -0.22 * k, 0.1 * k);
      p.move(body, -1.4 * k, 0, 0);
      p.turn(head, 0, 0, -0.18 * k);
      burn += k * 0.7;
    } else if (m.action === 'secondary') {
      const wind = pulse(m.t, 0.08, 0.1);
      const toss = pulse(m.t - 0.1, 0.09, 0.3);
      squash(p, body, -0.22 * wind + 0.2 * toss);
      m.lift += toss * 9;
      reach = toss * 2;
      spread += toss * 0.9;
      p.turn(head, 0, 0, 0.35 * toss);
      burn += toss;
    } else if (m.action === 'ultimate') {
      const k = smooth(m.t / 0.25) * (1 - smooth((m.t - 1.15) / 0.5));
      m.lift += k * (10 + Math.sin(m.clock * 6) * 1.2);
      spread += k * (1.75 + Math.sin(m.clock * 22) * 0.16);
      p.turn(head, 0, 0, 0.5 * k);
      p.turn(legR, 0, 0, -0.4 * k);
      p.turn(legL, 0, 0, -0.6 * k);
      burn += k * 0.35;
    } else if (m.action === 'dash') {
      const k = pulse(m.t, 0.04, 0.24);
      m.lift += k * 10;
      spread += k * (1.3 + Math.sin(m.t * 70) * 0.6);
      p.turn(body, 0, 0, -0.35 * k);
      p.size(body, 1 + 0.2 * k, 1 - 0.1 * k, 1 - 0.1 * k);
      p.turn(legR, 0, 0, -0.9 * k);
      p.turn(legL, 0, 0, -1.1 * k);
    }
    p.turn(wingR, -spread, 0, reach);
    p.turn(wingL, spread, 0, reach);
    p.size(flame, burn * awake, burn * (1 + Math.sin(m.clock * 14) * 0.12) * awake, burn * awake);
    collapse(p, m);
  };
};

const frog: AnimatorFactory = (rig) => {
  const [body, head, cape, armR, armL, spear, legR, legL] =
    ['body', 'head', 'cape', 'armR', 'armL', 'spear', 'legR', 'legL'].map((n) => rig.index(n));
  return (p, m) => {
    const breathe = Math.sin(m.clock * 2.1);
    const run = m.pace;
    const hop = Math.max(0, Math.sin(m.stride));
    const land = Math.max(0, -Math.sin(m.stride));
    m.lift = hop * 5.5 * run;
    squash(p, body, breathe * 0.02 + (hop * 0.1 - land * 0.13) * run + m.punch.value * 0.3);
    p.move(body, 0, -land * 1.6 * run, 0);
    p.turn(body, Math.sin(m.stride * 0.5) * 0.08 * run, 0, -0.18 * run + m.drag.value * 0.1);
    for (const leg of [legR, legL]) {
      p.turn(leg, 0, 0, (hop * -0.95 + land * 0.35) * run);
      p.size(leg, 1, 1 - hop * 0.12 * run, 1);
    }
    p.turn(head, m.sway.value * 0.1, m.look * 0.8, breathe * 0.03 + 0.12 * run);
    squash(p, head, breathe * 0.015);
    p.turn(cape, 0, m.sway.value * 0.35, -0.12 - 0.75 * run - m.drag.value * 0.5 + Math.sin(m.clock * 4) * 0.06 * (1 + run * 2));
    let shaft = -0.12 - run * 0.35 + breathe * 0.02;
    let sweep = 0;
    let raise = breathe * 0.04;
    if (m.action === 'primary') {
      const step = m.combo % 3;
      const k = snap(m.t / 0.09);
      const hold = 1 - smooth((m.t - 0.14) / 0.2);
      if (step === 2) {
        // Overhead slam with a leap.
        const up = pulse(m.t, 0.05, 0.09);
        const down = snap((m.t - 0.06) / 0.09) * (1 - smooth((m.t - 0.26) / 0.2));
        m.lift += up * 13;
        raise += up * 1.6 + down * 0.35;
        shaft += up * 0.7 - down * 1.75;
        p.turn(body, 0, 0, up * 0.35 - down * 0.5);
        squash(p, body, up * 0.18 - down * 0.2);
        p.turn(armL, 0, 0, up * 1.8 + down * 0.6);
      } else {
        const s = step === 0 ? 1 : -1;
        shaft = lerp(shaft, -1.55, clamp01(k * 1.4) * hold);
        sweep = s * lerp(-1.25, 0.95, k) * hold;
        raise += 0.35 * hold;
        p.turn(body, 0, sweep * 0.55, -0.12 * hold);
        p.move(body, 2.4 * hold, 0, 0);
        p.turn(head, 0, -sweep * 0.45, 0);
        p.turn(armL, 0, -sweep * 0.5, 0.5 * hold);
      }
    } else if (m.action === 'secondary') {
      const k = smooth(m.t / 0.07);
      const jig = Math.sin(m.t * 42);
      shaft = lerp(shaft, -0.95, k);
      raise += 0.3 * k;
      p.turn(body, 0, -0.35 * k, -0.45 * k);
      p.turn(head, 0, 0.3 * k, 0.3 * k);
      p.size(body, 1 + 0.12 * k, 1 - 0.1 * k, 1);
      p.turn(legR, 0, 0, jig * 0.9 * k);
      p.turn(legL, 0, 0, -jig * 0.9 * k);
      p.turn(armL, 0, 0, -0.8 * k);
      m.lift = Math.abs(jig) * 1.6;
    } else if (m.action === 'ultimate') {
      const k = smooth(m.t / 0.14) * (1 - smooth((m.t - 0.8) / 0.4));
      const thump = Math.abs(Math.sin(m.t * 11));
      raise += k * (1.7 + thump * 0.35);
      shaft += k * -0.2;
      p.turn(armL, 0.4 * k, 0, k * 1.6);
      p.turn(head, 0, 0, 0.35 * k);
      p.size(head, 1, 1 + 0.1 * k * thump, 1 + 0.06 * k);
      m.lift += k * thump * 5;
    } else if (m.action === 'dash') {
      const k = pulse(m.t, 0.07, 0.2);
      m.lift += k * 15;
      p.size(body, 1 + 0.25 * k, 1 - 0.12 * k, 1 - 0.1 * k);
      p.turn(legR, 0, 0, -1.5 * k);
      p.turn(legL, 0, 0, -1.5 * k);
      p.turn(cape, 0, 0, -1.1 * k);
      p.turn(body, 0, 0, -0.3 * k);
    }
    p.turn(armR, 0, sweep, raise);
    p.turn(armL, breathe * 0.03, 0, Math.sin(m.stride) * 0.25 * run);
    p.turn(spear, 0, 0, shaft - raise);
    collapse(p, m);
  };
};

const bat: AnimatorFactory = (rig) => {
  const [body, head, scarf, wingR, wingL, tipR, tipL, earR, earL, legR, legL] =
    ['body', 'head', 'scarf', 'wingR', 'wingL', 'tipR', 'tipL', 'earR', 'earL', 'legR', 'legL'].map((n) => rig.index(n));
  return (p, m) => {
    const run = m.pace;
    const awake = 1 - m.fallen;
    const beat = flutter(m, 6.5 + run * 4.5);
    const flap = Math.sin(beat) * awake;
    const lag = Math.sin(beat - 0.9) * awake;
    m.lift = (4 + Math.sin(beat - 1.6) * 1.5) * awake;
    let up = 0.05 + flap * (0.42 + run * 0.12);
    let tip = lag * 0.5;
    let sweep = -0.22 - run * 0.2;
    p.turn(body, m.sway.value * 0.25, 0, -0.3 * run + m.drag.value * 0.15);
    squash(p, body, m.punch.value * 0.3 - flap * 0.03);
    p.turn(head, m.sway.value * 0.12, m.look * 0.8, 0.22 * run + Math.sin(m.clock * 1.7) * 0.03);
    const flick = Math.max(0, Math.sin(m.clock * 1.3) - 0.93) * 5;
    p.turn(earR, -m.sway.value * 0.4, flick, m.drag.value * 0.5 + 0.4 * run + flap * 0.05);
    p.turn(earL, -m.sway.value * 0.4, 0, m.drag.value * 0.5 + 0.4 * run + flap * 0.05);
    p.turn(scarf, 0, m.sway.value * 0.6 + Math.sin(m.clock * 5) * 0.12, 0.45 - 0.35 * run + Math.sin(m.clock * 6.3) * 0.12);
    p.turn(legR, 0, 0, -0.35 * run - 0.1 + flap * 0.08);
    p.turn(legL, 0, 0, -0.55 * run - 0.2 + lag * 0.08);
    if (m.action === 'primary') {
      // Both wings scissor forward.
      const k = pulse(m.t, 0.055, 0.22);
      sweep += 1.25 * k;
      tip += 0.4 * k;
      up *= 1 - k;
      p.move(body, 2.5 * k, 0, 0);
      p.turn(body, 0, (m.combo % 2 ? 1 : -1) * 0.25 * k, -0.2 * k);
      p.turn(head, 0, 0, -0.15 * k);
    } else if (m.action === 'secondary') {
      const k = 1 - smooth(m.t / 0.38);
      p.turn(body, 0, k * k * TAU, -0.25 * k);
      sweep += 0.9 * k;
      up = lerp(up, 0.1, k);
      m.lift += k * 7;
      squash(p, body, -0.15 * k);
    } else if (m.action === 'ultimate') {
      const k = smooth(m.t / 0.12) * (1 - smooth((m.t - 0.7) / 0.5));
      m.lift += 9 * k;
      up = lerp(up, 0.75 + Math.sin(m.clock * 26) * 0.12, k);
      tip = lerp(tip, 0.35, k);
      sweep = lerp(sweep, 0.15, k);
      p.turn(head, 0, 0, 0.45 * k);
      p.size(wingR, 1 + 0.15 * k, 1 + 0.15 * k, 1 + 0.2 * k);
      p.size(wingL, 1 + 0.15 * k, 1 + 0.15 * k, 1 + 0.2 * k);
    } else if (m.action === 'dash') {
      const k = pulse(m.t, 0.04, 0.24);
      sweep -= 0.75 * k;
      up = lerp(up, 0.35, k);
      tip = lerp(tip, 0.5, k);
      p.turn(body, 0, 0, -0.75 * k);
      p.turn(head, 0, 0, 0.6 * k);
      p.size(body, 1 - 0.1 * k, 1 + 0.25 * k, 1 - 0.12 * k);
    }
    if (m.fallen > 0) {
      up = lerp(up, -0.5, m.fallen);
      tip = lerp(tip, -0.7, m.fallen);
    }
    p.turn(wingR, -up, sweep, 0);
    p.turn(wingL, up, -sweep, 0);
    p.turn(tipR, -tip, sweep * 0.35, 0);
    p.turn(tipL, tip, -sweep * 0.35, 0);
    m.shadow = 1 - m.lift * 0.012;
    collapse(p, m);
  };
};

const snake: AnimatorFactory = (rig) => {
  const [base, body, chest, head, tongue, armR, armL, tail1, tail2, tail3] =
    ['base', 'body', 'chest', 'head', 'tongue', 'armR', 'armL', 'tail1', 'tail2', 'tail3'].map((n) => rig.index(n));
  return (p, m) => {
    const run = m.pace;
    const breathe = Math.sin(m.clock * 1.8);
    const wave = (lag: number) => Math.sin(m.stride * 0.8 - lag) * run + Math.sin(m.clock * 1.4 - lag) * 0.22;
    p.turn(base, 0, wave(0) * 0.2, 0);
    p.turn(body, wave(0.4) * 0.12, wave(0.6) * -0.16, -0.22 * run + m.drag.value * 0.12);
    p.turn(chest, wave(0.9) * -0.1, wave(1) * -0.12, breathe * 0.025 - 0.05 * run);
    squash(p, chest, breathe * 0.018 + m.punch.value * 0.25);
    p.turn(head, m.sway.value * 0.1, m.look * 0.8 + wave(1.5) * 0.1, 0.25 * run + breathe * 0.03);
    p.turn(tail1, 0, wave(1.2) * 0.42 + m.sway.value * 0.4, 0);
    p.turn(tail2, 0, wave(2.4) * 0.62 + m.sway.value * 0.4, 0);
    p.turn(tail3, wave(3.2) * 0.2, wave(3.6) * 0.7, breathe * 0.12);
    const lick = Math.max(0, Math.sin(m.clock * 1.1) - 0.72) * 3.5;
    p.size(tongue, Math.min(1, lick) + 0.01, 1, 1);
    p.turn(tongue, 0, Math.sin(m.clock * 28) * 0.2, Math.sin(m.clock * 21) * 0.15);
    let raise = breathe * 0.06 + 0.1;
    let spread = 0.05;
    if (m.action === 'primary') {
      const up = pulse(m.t, 0.1, 0.1);
      const slam = pulse(m.t - 0.12, 0.08, 0.34);
      raise += up * 2 - slam * 0.35;
      spread += up * 0.35;
      p.turn(body, 0, 0, up * 0.22 - slam * 0.42);
      p.turn(chest, 0, 0, up * 0.12 - slam * 0.25);
      p.turn(head, 0, 0, slam * 0.45 - up * 0.1);
      squash(p, body, up * 0.12 - slam * 0.12);
    } else if (m.action === 'secondary') {
      const k = pulse(m.t, 0.1, 0.55);
      raise += 0.75 * k;
      spread += 1.15 * k;
      squash(p, body, 0.12 * k);
      p.turn(chest, 0, 0, 0.18 * k);
      p.size(chest, 1, 1, 1 + 0.14 * k);
    } else if (m.action === 'ultimate') {
      const k = smooth(m.t / 0.25) * (1 - smooth((m.t - 1.1) / 0.55));
      raise += 2.2 * k + Math.sin(m.clock * 17) * 0.08 * k;
      spread += 0.55 * k;
      squash(p, body, 0.18 * k);
      p.turn(head, 0, 0, 0.5 * k);
      p.turn(chest, 0, Math.sin(m.clock * 5) * 0.15 * k, 0.12 * k);
    } else if (m.action === 'dash') {
      const k = pulse(m.t, 0.05, 0.24);
      p.turn(body, 0, 0, -0.95 * k);
      p.turn(head, 0, 0, 0.95 * k);
      p.size(base, 1 + 0.25 * k, 1 - 0.15 * k, 1);
      raise -= 1.1 * k;
      p.turn(tail1, 0, Math.sin(m.t * 45) * 0.4 * k, 0);
    }
    p.turn(armR, -spread, 0, raise);
    p.turn(armL, spread, 0, raise);
    collapse(p, m);
  };
};

export const HERO_ANIMATORS: Record<ClassId, AnimatorFactory> = { hen, frog, bat, snake };
