import type { SfxName } from './catalog';
import { bell, crackle, drive, filtered, layers, sweep, throat, whoosh } from './voices';
import { drum, modal, noiseHit, thud } from '../dsp/drums';
import { BANJO, pluck } from '../dsp/strings';

/** [mono] or [mono, reverb amount, reverb seconds] for sounds big enough to deserve a stereo room. */
export type Recipe = (sr: number, v: number) => Float32Array | { dry: Float32Array; wet: number; t60: number };

const big = (dry: Float32Array, wet = 0.35, t60 = 1.4): { dry: Float32Array; wet: number; t60: number } => ({ dry, wet, t60 });
const click = (sr: number, hz: number, seed: number): Float32Array => noiseHit(sr, Math.floor(0.03 * sr), 0.0025, [['band', hz, 0.7]], seed);
const dust = (sr: number, s: number, hz: number, seed: number): Float32Array => noiseHit(sr, Math.floor(s * sr), s / 4, [['low', hz, 0.7]], seed, 0.003);
const boom = (sr: number, s: number, top: number, bottom: number): Float32Array => thud(sr, Math.floor(s * sr), top, bottom, s * 0.08, s * 0.24);
const n = (sr: number, s: number): number => Math.floor(s * sr);
/** Notes named from A so tuned stingers can be transposed to the track's key. */
const A4 = 69;
const strum = (sr: number, seconds: number, notes: number[], gap: number, vel = 0.85): Float32Array =>
  layers(sr, seconds, ...notes.map((p, i): [Float32Array, number, number] => [filtered(pluck(sr, p, vel, { ...BANJO, length: 1.4 }, 40 + i), sr, ['high', 160, 0.7], ['peak', 720, 1.6, 4]), 0.7, i * gap]));
const chime = (sr: number, seconds: number, notes: number[], gap: number, decay: number): Float32Array =>
  layers(sr, seconds, ...notes.map((p, i): [Float32Array, number, number] => [bell(sr, seconds - i * gap, p, decay), 0.55, i * gap]));

/* ---------- Heroes ---------- */

const heroes: Partial<Record<SfxName, Recipe>> = {
  // Oracle: glassy, high, precise.
  'cast-hen-primary': (sr, v) => layers(sr, 0.16, [sweep(sr, 0.12, [[0, 1900 + v * 130], [0.3, 1050], [1, 520]], [[0, 1], [0.15, 0.7], [1, 0]], 'fm', 1.6, 1.5), 0.8], [click(sr, 5200, v), 0.5], [whoosh(sr, 0.1, [[0, 5000], [1, 1800]], [[0, 0.6], [1, 0]], 1.5, v), 0.4]),
  'cast-hen-secondary': (sr) => layers(sr, 0.5, [sweep(sr, 0.4, [[0, 240], [0.5, 520], [1, 900]], [[0, 0], [0.1, 1], [1, 0]], 'fm', 2.4, 0.5), 0.7], [boom(sr, 0.2, 260, 120), 0.7], [whoosh(sr, 0.35, [[0, 700], [1, 2400]], [[0, 0.8], [1, 0]], 1.2, 5), 0.6]),
  'cast-hen-ultimate': (sr) => big(layers(sr, 2.2, [sweep(sr, 1.1, [[0, 180], [1, 1500]], [[0, 0], [0.7, 0.7], [1, 0]], 'fm', 3, 1.5), 0.5], [whoosh(sr, 1.2, [[0, 400], [1, 5200]], [[0, 0], [0.9, 1], [1, 0]], 1, 9), 0.8], [chime(sr, 1.6, [81, 88, 93, 100], 0.07, 0.5), 0.5, 0.1], [boom(sr, 0.9, 160, 42), 0.9])),
  'cast-hen-dash': (sr, v) => layers(sr, 0.3, ...[0, 0.05, 0.1, 0.15].map((at, i): [Float32Array, number, number] => [whoosh(sr, 0.07, [[0, 900 + i * 150], [1, 1900]], [[0, 0], [0.3, 1], [1, 0]], 0.9, 11 + i + v * 7), 1 - i * 0.15, at]), [throat(sr, { seconds: 0.12, hz: [[0, 620], [0.5, 880], [1, 700]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[1200, 1500, 4, 1], [2600, 2900, 4, 0.7]], breath: 0.2, growl: [0.2, 60], seed: v }), 0.35, 0.02]),
  // Breaker: wood, leather, weight.
  'cast-frog-primary': (sr, v) => layers(sr, 0.24, [whoosh(sr, 0.2, [[0, 350], [0.5, 1500 + v * 150], [1, 600]], [[0, 0], [0.45, 1], [1, 0]], 1.1, 21 + v), 1], [boom(sr, 0.12, 190, 90), 0.4, 0.05]),
  'cast-frog-heavy': (sr, v) => layers(sr, 0.36, [whoosh(sr, 0.3, [[0, 200], [0.6, 1100], [1, 300]], [[0, 0], [0.6, 1], [1, 0]], 1, 31 + v), 1], [throat(sr, { seconds: 0.26, hz: [[0, 90], [0.4, 135], [1, 80]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[420, 600, 4, 1], [1100, 900, 4, 0.5]], breath: 0.25, growl: [0.5, 38], seed: v }), 0.7]),
  'cast-frog-secondary': (sr) => layers(sr, 0.7, [throat(sr, { seconds: 0.55, hz: [[0, 85], [0.3, 170], [1, 70]], amp: [[0, 0], [0.1, 1], [0.6, 0.7], [1, 0]], formants: [[480, 700, 4, 1.2], [1250, 1000, 4, 0.6]], breath: 0.2, growl: [0.6, 34], seed: 3 }), 0.9], [whoosh(sr, 0.6, [[0, 250], [0.7, 900], [1, 300]], [[0, 0.2], [0.4, 1], [1, 0]], 0.8, 41), 0.8], [boom(sr, 0.3, 180, 60), 0.9]),
  'cast-frog-ultimate': (sr) => big(layers(sr, 2.4, ...[0, 0.13, 0.22, 0.36, 0.47, 0.62, 0.78, 0.9].map((at, i): [Float32Array, number, number] => [throat(sr, { seconds: 0.4, hz: [[0, 95 + (i * 37) % 70], [0.3, 190 + (i * 53) % 90], [1, 90]], amp: [[0, 0], [0.12, 1], [1, 0]], formants: [[500, 720, 4, 1], [1300, 1100, 4, 0.6]], breath: 0.15, growl: [0.55, 30 + i * 3], seed: i }), 0.5, at]), ...[0, 0.18, 0.36, 0.54, 0.72, 0.9, 1.08, 1.26].map((at): [Float32Array, number, number] => [boom(sr, 0.35, 150, 48), 0.6, at]), [dust(sr, 1.8, 500, 3), 0.6]), 0.3),
  'cast-frog-dash': (sr, v) => layers(sr, 0.26, [sweep(sr, 0.2, [[0, 150], [0.6, 420 + v * 30], [1, 300]], [[0, 0.9], [0.5, 0.6], [1, 0]]), 0.7], [whoosh(sr, 0.22, [[0, 500], [1, 1400]], [[0, 0.7], [1, 0]], 1, 51 + v), 0.6]),
  // Shade: steel and breath.
  'cast-bat-primary': (sr, v) => layers(sr, 0.2, ...[0, 0.018, 0.036].map((at, i): [Float32Array, number, number] => [whoosh(sr, 0.09, [[0, 6200 - i * 500 + v * 200], [1, 2600]], [[0, 0], [0.15, 1], [1, 0]], 2.4, 61 + i + v * 5), 0.8, at]), [modal(sr, n(sr, 0.14), 3300 + v * 120, [[1, 0.5, 0.02], [1.51, 0.4, 0.016], [2.3, 0.3, 0.01]], v), 0.35]),
  'cast-bat-secondary': (sr) => layers(sr, 0.5, [whoosh(sr, 0.16, [[0, 500], [1, 5500]], [[0, 0], [0.9, 1], [1, 0]], 1.3, 71), 0.9], [sweep(sr, 0.3, [[0, 1400], [1, 130]], [[0, 0.8], [1, 0]], 'fm', 2, 0.5), 0.6, 0.12], [modal(sr, n(sr, 0.35), 2600, [[1, 0.6, 0.07], [1.48, 0.5, 0.05], [2.21, 0.4, 0.04]], 4), 0.5, 0.15]),
  'cast-bat-ultimate': (sr) => big(layers(sr, 2.3, ...Array.from({ length: 16 }, (_, i): [Float32Array, number, number] => [throat(sr, { seconds: 0.09, hz: [[0, 2600 + (i * 311) % 900], [0.4, 3700], [1, 2300]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[3200, 3900, 3, 1]], breath: 0.3, growl: [0.3, 90], seed: i }), 0.3, i * 0.055]), [whoosh(sr, 1.3, [[0, 300], [0.5, 2400], [1, 700]], [[0, 0], [0.4, 1], [1, 0]], 0.8, 77), 0.9], [boom(sr, 1, 130, 40), 0.9, 0.1])),
  'cast-bat-dash': (sr, v) => layers(sr, 0.22, [whoosh(sr, 0.2, [[0, 1000], [0.4, 4200], [1, 900]], [[0, 0.4], [0.3, 1], [1, 0]], 1, 81 + v), 1], [sweep(sr, 0.12, [[0, 900], [1, 260]], [[0, 0.5], [1, 0]]), 0.3]),
  // Warden: stone, gravity, slow air.
  'cast-snake-primary': (sr, v) => layers(sr, 0.4, [sweep(sr, 0.32, [[0, 60], [0.7, 190 + v * 10], [1, 120]], [[0, 0], [0.4, 1], [1, 0]], 'fm', 2, 0.5), 0.7], [crackle(sr, 0.3, [[0, 160], [1, 20]], 300, 1600, 0.006, 91 + v), 0.6], [whoosh(sr, 0.35, [[0, 200], [1, 900]], [[0, 0], [0.6, 1], [1, 0]], 1, 91 + v), 0.6]),
  'cast-snake-secondary': (sr) => big(layers(sr, 1.3, [sweep(sr, 1, [[0, 110], [0.2, 220], [1, 220]], [[0, 0], [0.12, 1], [1, 0]], 'fm', 1.4, 2), 0.6], [chime(sr, 1.2, [69, 76, 81], 0.03, 0.45), 0.5], [boom(sr, 0.5, 170, 65), 0.9], [throat(sr, { seconds: 0.4, hz: [[0, 200], [1, 160]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[5200, 4300, 2, 1]], breath: 1, growl: [0, 1], seed: 5 }), 0.25]), 0.25, 1.2),
  'cast-snake-ultimate': (sr) => big(layers(sr, 2.6, [sweep(sr, 1.6, [[0, 400], [1, 30]], [[0, 0], [0.1, 0.9], [0.8, 0.8], [1, 0]], 'fm', 3, 0.5), 0.8], [whoosh(sr, 1.5, [[0, 3500], [1, 120]], [[0, 0.2], [0.6, 1], [1, 0]], 1.1, 99), 0.9], [boom(sr, 1.6, 110, 30), 1, 0.05]), 0.35, 2),
  'cast-snake-dash': (sr, v) => layers(sr, 0.4, [throat(sr, { seconds: 0.36, hz: [[0, 150], [1, 120]], amp: [[0, 0], [0.25, 1], [1, 0]], formants: [[4200, 5600, 2, 1], [2200, 2600, 2, 0.5]], breath: 1, growl: [0.35, 26], seed: v }), 0.9], [whoosh(sr, 0.36, [[0, 300], [0.5, 800], [1, 300]], [[0, 0], [0.4, 1], [1, 0]], 0.9, 101 + v), 0.6]),

  // Impacts: transient + body + tail.
  'hit-hen': (sr, v) => layers(sr, 0.17, [click(sr, 4200, v), 1], [sweep(sr, 0.09, [[0, 1500 + v * 160], [1, 380]], [[0, 1], [1, 0]], 'fm', 2, 1.4), 0.6], [boom(sr, 0.12, 260, 120), 0.8], [crackle(sr, 0.14, [[0, 220], [1, 0]], 2800, 7000, 0.004, 111 + v), 0.3]),
  'hit-frog': (sr, v) => drive(layers(sr, 0.24, [click(sr, 2300, 7 + v), 1], [boom(sr, 0.2, 240 + v * 14, 66), 1.1], [modal(sr, n(sr, 0.1), 340 + v * 25, [[1, 0.6, 0.02], [2.3, 0.4, 0.012], [3.9, 0.3, 0.007]], v), 0.6], [dust(sr, 0.16, 1300, 121 + v), 0.6]), 1.5),
  'hit-bat': (sr, v) => layers(sr, 0.18, [noiseHit(sr, n(sr, 0.12), 0.014, [['high', 2600, 0.7], ['peak', 5200, 1, 5]], 131 + v), 0.8], [modal(sr, n(sr, 0.15), 2100 + v * 170, [[1, 0.5, 0.035], [1.47, 0.4, 0.025], [2.6, 0.3, 0.014]], v), 0.35], [boom(sr, 0.12, 220, 95), 0.9], [throat(sr, { seconds: 0.08, hz: [[0, 200], [1, 90]], amp: [[0, 1], [1, 0]], formants: [[900, 500, 2, 1]], breath: 0.9, growl: [0, 1], seed: v }), 0.5]),
  'hit-snake': (sr, v) => drive(layers(sr, 0.32, [click(sr, 1500, 14 + v), 1], [boom(sr, 0.28, 180 + v * 10, 52), 1.2], [crackle(sr, 0.28, [[0, 260], [0.4, 80], [1, 0]], 350, 2200, 0.007, 141 + v), 0.55], [dust(sr, 0.2, 700, 143 + v), 0.8]), 1.4),
  'hit-crit': (sr, v) => drive(layers(sr, 0.42, [click(sr, 3600, 17 + v), 1.2], [boom(sr, 0.3, 320, 58), 1.2], [noiseHit(sr, n(sr, 0.2), 0.035, [['band', 2600, 0.6]], 151 + v), 0.8], [modal(sr, n(sr, 0.4), 1860 + v * 90, [[1, 0.6, 0.11], [1.5, 0.5, 0.09], [2.52, 0.4, 0.05]], 5), 0.4]), 1.4)
};

/* ---------- Enemies ---------- */

const yelp = (sr: number, v: number, base: number, seconds: number): Float32Array => throat(sr, { seconds, hz: [[0, base], [0.2, base * (1.7 + v * 0.12)], [1, base * 0.6]], amp: [[0, 0], [0.08, 1], [0.4, 0.6], [1, 0]], formants: [[900, 600, 4, 1], [2100, 1500, 4, 0.7]], breath: 0.18, growl: [0.25, 55], seed: v });
const caw = (sr: number, v: number, base: number, seconds: number): Float32Array => throat(sr, { seconds, hz: [[0, base * 1.15], [0.3, base], [1, base * 0.7]], amp: [[0, 0], [0.1, 1], [0.6, 0.8], [1, 0]], formants: [[1350 + v * 60, 1100, 4, 1], [2500, 2300, 4, 0.8]], breath: 0.4, growl: [0.65, 85 + v * 9], seed: 7 + v });
const growl = (sr: number, v: number, base: number, seconds: number, rate: number): Float32Array => throat(sr, { seconds, hz: [[0, base * 0.8], [0.4, base * 1.3], [1, base * 0.7]], amp: [[0, 0], [0.25, 1], [0.7, 0.8], [1, 0]], formants: [[380, 560, 3, 1.2], [1050, 820, 4, 0.7], [2300, 2100, 4, 0.25]], breath: 0.25, growl: [0.75, rate], seed: 13 + v });
const pop = (sr: number, v: number): Float32Array => layers(sr, 0.2, [boom(sr, 0.16, 330 + v * 20, 74), 1], [click(sr, 2600, 160 + v), 0.8], [dust(sr, 0.18, 1600, 163 + v), 0.6]);

const foes: Partial<Record<SfxName, Recipe>> = {
  'kill-bird': (sr, v) => layers(sr, 0.42, [pop(sr, v), 0.9], [caw(sr, v, 560 + v * 60, 0.16), 0.55, 0.01], ...[0, 1, 2, 3].map((i): [Float32Array, number, number] => [whoosh(sr, 0.08, [[0, 1500], [1, 3200]], [[0, 0], [0.3, 1], [1, 0]], 0.8, 170 + i + v * 5), 0.35 - i * 0.06, 0.06 + i * 0.07])),
  'kill-beast': (sr, v) => layers(sr, 0.4, [pop(sr, v), 1], [yelp(sr, v, 330 + v * 45, 0.26), 0.6, 0.015], [dust(sr, 0.3, 900, 180 + v), 0.4]),
  'kill-boar': (sr, v) => drive(layers(sr, 0.8, [boom(sr, 0.5, 210, 44), 1.2], [growl(sr, v, 120, 0.55, 33), 0.9, 0.02], [dust(sr, 0.5, 600, 185 + v), 0.8], [crackle(sr, 0.4, [[0, 120], [1, 0]], 250, 1400, 0.008, 186 + v), 0.4]), 1.3),
  'kill-moth': (sr, v) => layers(sr, 0.42, [pop(sr, v), 0.7], [crackle(sr, 0.4, [[0, 160], [1, 10]], 2400, 6800, 0.006, 190 + v), 0.5], [sweep(sr, 0.3, [[0, 1300], [1, 300]], [[0, 0.6], [1, 0]], 'fm', 2, 2.5), 0.4]),
  'kill-husk': (sr, v) => layers(sr, 0.7, [boom(sr, 0.25, 200, 70), 0.9], [crackle(sr, 0.65, [[0, 420], [0.3, 180], [1, 10]], 700, 4200, 0.004, 200 + v), 0.8], [modal(sr, n(sr, 0.2), 230 + v * 20, [[1, 0.7, 0.03], [2.4, 0.6, 0.02], [4.1, 0.4, 0.012]], v), 0.8], [whoosh(sr, 0.5, [[0, 2600], [1, 500]], [[0, 0.6], [1, 0]], 0.7, 203 + v), 0.4]),
  'kill-psi': (sr, v) => layers(sr, 0.6, [crackle(sr, 0.5, [[0, 240], [0.3, 90], [1, 0]], 2200, 6400, 0.03, 210 + v), 0.35], [sweep(sr, 0.45, [[0, 1700], [1, 210]], [[0, 0.8], [1, 0]], 'fm', 3, 1.41), 0.5]),
  'kill-elite': (sr) => big(layers(sr, 1.5, [boom(sr, 0.9, 230, 40), 1.2], [noiseHit(sr, n(sr, 0.5), 0.08, [['band', 1500, 0.5]], 220), 0.8], [crackle(sr, 0.8, [[0, 200], [1, 0]], 1800, 6000, 0.03, 221), 0.3], [chime(sr, 1.3, [81, 88, 93], 0.06, 0.4), 0.45, 0.08])),
  'kill-swarm': (sr, v) => drive(layers(sr, 0.9, [boom(sr, 0.7, 240, 42), 1.2], [noiseHit(sr, n(sr, 0.6), 0.1, [['low', 2400, 0.7]], 230 + v), 0.8], [crackle(sr, 0.7, [[0, 300], [1, 0]], 500, 3800, 0.008, 231 + v), 0.5]), 1.3),
  'foe-crow': (sr, v) => caw(sr, v, 480 + v * 50, 0.2),
  'foe-fox': (sr, v) => layers(sr, 0.4, [throat(sr, { seconds: 0.34, hz: [[0, 420], [0.5, 760 + v * 60], [1, 520]], amp: [[0, 0], [0.15, 1], [1, 0]], formants: [[1000, 1400, 4, 1], [2400, 2700, 4, 0.7]], breath: 0.3, growl: [0.45, 48], seed: v }), 1], [whoosh(sr, 0.3, [[0, 400], [1, 1800]], [[0, 0], [0.8, 1], [1, 0]], 1, 240 + v), 0.4]),
  'foe-weasel': (sr, v) => layers(sr, 0.5, [crackle(sr, 0.45, [[0, 60], [0.6, 260], [1, 60]], 200, 1100, 0.01, 250 + v), 0.8], [yelp(sr, v, 780, 0.13), 0.35, 0.28], [dust(sr, 0.45, 350, 252 + v), 1]),
  'foe-skunk': (sr, v) => layers(sr, 0.4, [throat(sr, { seconds: 0.3, hz: [[0, 170], [1, 120]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[3800, 2600, 1.6, 1]], breath: 0.95, growl: [0.3, 40], seed: v }), 0.7], [sweep(sr, 0.18, [[0, 180], [0.5, 340], [1, 150]], [[0, 0.8], [1, 0]]), 0.7, 0.1]),
  'foe-hawk': (sr, v) => throat(sr, { seconds: 0.55, hz: [[0, 1700], [0.12, 2650 + v * 120], [1, 1750]], amp: [[0, 0], [0.08, 1], [0.6, 0.7], [1, 0]], formants: [[2600, 2100, 3, 1], [4400, 3900, 3, 0.5]], breath: 0.35, growl: [0.35, 70], seed: v }),
  'foe-raccoon': (sr, v) => layers(sr, 0.4, ...[0, 0.07, 0.14].map((at, i): [Float32Array, number, number] => [throat(sr, { seconds: 0.07, hz: [[0, 520 + i * 60 + v * 30], [1, 640]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[1100, 1300, 4, 1], [2500, 2500, 4, 0.5]], breath: 0.15, growl: [0.5, 60], seed: i + v }), 0.7, at]), [modal(sr, n(sr, 0.18), 940 + v * 70, [[1, 0.5, 0.04], [1.7, 0.5, 0.03], [2.9, 0.4, 0.02]], v), 0.5, 0.18]),
  'foe-owl': (sr, v) => layers(sr, 0.8, [throat(sr, { seconds: 0.2, hz: [[0, 360], [0.4, 420], [1, 380]], amp: [[0, 0], [0.3, 1], [1, 0]], formants: [[420, 420, 6, 1.4]], breath: 0.2, growl: [0, 1], seed: v }), 0.8], [throat(sr, { seconds: 0.45, hz: [[0, 380], [0.2, 450 + v * 20], [1, 330]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[430, 400, 6, 1.4], [2600, 3000, 3, 0.15]], breath: 0.25, growl: [0.15, 30], seed: v + 3 }), 1, 0.24]),
  'foe-boar': (sr, v) => layers(sr, 0.75, [growl(sr, v, 105, 0.65, 27), 1], [crackle(sr, 0.4, [[0, 60], [1, 60]], 200, 700, 0.012, 260 + v), 0.5, 0.2]),
  'foe-moth': (sr, v) => layers(sr, 0.7, [sweep(sr, 0.65, [[0, 260], [1, 1250 + v * 80]], [[0, 0], [0.8, 0.8], [1, 0]], 'fm', 2.5, 2.01), 0.6], [whoosh(sr, 0.65, [[0, 600], [1, 2600]], [[0, 0], [0.9, 1], [1, 0]], 2, 270 + v), 0.6]),
  'foe-husk': (sr, v) => layers(sr, 0.5, [crackle(sr, 0.4, [[0, 300], [1, 60]], 900, 3600, 0.004, 280 + v), 0.6], [modal(sr, n(sr, 0.25), 175 + v * 15, [[1, 0.7, 0.05], [2.8, 0.5, 0.03], [5.1, 0.3, 0.015]], v), 0.8], [throat(sr, { seconds: 0.4, hz: [[0, 110], [1, 85]], amp: [[0, 0], [0.4, 1], [1, 0]], formants: [[700, 450, 3, 1], [1700, 1400, 3, 0.4]], breath: 0.85, growl: [0.3, 18], seed: v }), 0.7]),
  'foe-howler': (sr, v) => drive(layers(sr, 0.9, [growl(sr, v, 82, 0.8, 24), 1.3], [throat(sr, { seconds: 0.5, hz: [[0, 240], [0.3, 390 + v * 30], [1, 210]], amp: [[0, 0], [0.2, 1], [1, 0]], formants: [[700, 900, 4, 1], [1700, 1500, 4, 0.6]], breath: 0.25, growl: [0.5, 42], seed: v }), 0.5, 0.1], [boom(sr, 0.5, 120, 50), 0.6]), 1.4),
  'foe-harvester': (sr, v) => drive(layers(sr, 1, [sweep(sr, 0.9, [[0, 48], [0.5, 96 + v * 8], [1, 60]], [[0, 0], [0.3, 1], [1, 0]], 'saw'), 0.8], ...Array.from({ length: 8 }, (_, i): [Float32Array, number, number] => [modal(sr, n(sr, 0.12), 520 + (i * 137) % 300, [[1, 0.5, 0.02], [2.76, 0.5, 0.016], [5.4, 0.3, 0.01]], i + v), 0.4, 0.05 + i * (0.12 - i * 0.004)]), [whoosh(sr, 0.9, [[0, 300], [1, 1600]], [[0, 0], [0.7, 1], [1, 0]], 0.8, 290 + v), 0.6]), 1.5),
  'foe-heart': (sr, v) => drive(layers(sr, 1.1, [sweep(sr, 0.9, [[0, 55], [0.3, 110], [1, 41]], [[0, 0], [0.15, 1], [1, 0]], 'fm', 4, 1.41), 1], [chime(sr, 1, [57 + v, 63 + v, 70 + v], 0.02, 0.35), 0.35], [boom(sr, 0.6, 130, 38), 0.9]), 1.2)
};

/* ---------- World effects ---------- */

const effects: Partial<Record<SfxName, Recipe>> = {
  'fx-bolt-hit': (sr, v) => layers(sr, 0.16, [crackle(sr, 0.14, [[0, 420], [1, 0]], 2600, 7600, 0.006, 300 + v), 0.6], [sweep(sr, 0.08, [[0, 2100 + v * 200], [1, 700]], [[0, 0.8], [1, 0]]), 0.5]),
  'fx-arc': (sr, v) => layers(sr, 0.2, [filtered(sweep(sr, 0.16, [[0, 130 + v * 25], [1, 90]], [[0, 1], [0.5, 0.5], [1, 0]], 'saw'), sr, ['high', 1600, 0.7]), 1], [crackle(sr, 0.18, [[0, 700], [1, 100]], 2400, 8000, 0.002, 310 + v), 0.7], [click(sr, 5000, 311 + v), 0.8]),
  'fx-thunder': (sr, v) => drive(layers(sr, 0.9, [click(sr, 3800, 320 + v), 1.4], [noiseHit(sr, n(sr, 0.8), 0.13, [['low', 3400, 0.7], ['peak', 240, 0.8, 5]], 321 + v), 1], [boom(sr, 0.7, 170, 40), 1.1], [crackle(sr, 0.4, [[0, 500], [1, 0]], 1500, 6000, 0.003, 322 + v), 0.5]), 1.4),
  'fx-egg-burst': (sr) => drive(layers(sr, 0.8, [crackle(sr, 0.12, [[0, 600], [1, 60]], 1800, 5200, 0.004, 330), 0.7], [boom(sr, 0.6, 260, 46), 1.2], [noiseHit(sr, n(sr, 0.4), 0.06, [['band', 900, 0.5]], 331), 0.9], [sweep(sr, 0.4, [[0, 1100], [1, 160]], [[0, 0.7], [1, 0]], 'fm', 2, 1.5), 0.5]), 1.3),
  'fx-meteor-impact': (sr, v) => drive(layers(sr, 1, [boom(sr, 0.9, 260 - v * 20, 36), 1.3], [noiseHit(sr, n(sr, 0.7), 0.1, [['low', 1900, 0.7]], 340 + v), 1], [crackle(sr, 0.8, [[0, 260], [1, 0]], 350, 3000, 0.009, 341 + v), 0.5], [click(sr, 2400, 342 + v), 1]), 1.5),
  'fx-slam': (sr, v) => drive(layers(sr, 0.6, [boom(sr, 0.5, 190 + v * 12, 44), 1.3], [click(sr, 1300, 350 + v), 1], [dust(sr, 0.45, 900, 351 + v), 0.9], [crackle(sr, 0.4, [[0, 160], [1, 0]], 250, 1500, 0.008, 352 + v), 0.4]), 1.4),
  'fx-spear': (sr, v) => layers(sr, 0.2, [whoosh(sr, 0.16, [[0, 800], [0.5, 2700 + v * 200], [1, 1000]], [[0, 0], [0.3, 1], [1, 0]], 1.6, 360 + v), 1], [modal(sr, n(sr, 0.1), 420, [[1, 0.5, 0.02], [2.7, 0.4, 0.012]], v), 0.4, 0.05]),
  'fx-claw': (sr, v) => layers(sr, 0.22, ...[0, 0.025, 0.05].map((at, i): [Float32Array, number, number] => [whoosh(sr, 0.12, [[0, 1800 + i * 300], [1, 4200]], [[0, 0], [0.25, 1], [1, 0]], 1.8, 370 + i + v * 3), 0.7, at])),
  'fx-dive': (sr) => layers(sr, 0.5, [whoosh(sr, 0.3, [[0, 4500], [1, 500]], [[0, 1], [1, 0]], 1.2, 380), 0.9], [boom(sr, 0.35, 280, 58), 1], [modal(sr, n(sr, 0.4), 2300, [[1, 0.5, 0.1], [1.52, 0.4, 0.08], [2.4, 0.3, 0.05]], 6), 0.35]),
  'fx-clone-strike': (sr, v) => layers(sr, 0.28, [whoosh(sr, 0.12, [[0, 700], [1, 3600]], [[0, 0], [0.7, 1], [1, 0]], 1.4, 390 + v), 0.8], [boom(sr, 0.18, 250, 80), 0.9, 0.08], [noiseHit(sr, n(sr, 0.12), 0.015, [['high', 2400, 0.7]], 391 + v), 0.6, 0.08]),
  'fx-shockwave': (sr) => layers(sr, 0.8, [boom(sr, 0.7, 120, 38), 1.2], [whoosh(sr, 0.7, [[0, 1400], [1, 160]], [[0, 0.3], [0.2, 1], [1, 0]], 0.8, 400), 1]),
  'fx-nova': (sr) => layers(sr, 0.8, [sweep(sr, 0.6, [[0, 700], [1, 90]], [[0, 1], [1, 0]], 'fm', 3, 1.5), 0.7], [boom(sr, 0.5, 200, 50), 1], [whoosh(sr, 0.6, [[0, 600], [1, 3800]], [[0, 1], [1, 0]], 0.8, 410), 0.6]),
  'fx-explosion': (sr, v) => drive(layers(sr, 0.9, [boom(sr, 0.7, 220 + v * 15, 40), 1.2], [noiseHit(sr, n(sr, 0.8), 0.11, [['low', 2600 - v * 300, 0.7]], 420 + v), 1.1], [click(sr, 2800, 421 + v), 1.1], [crackle(sr, 0.7, [[0, 180], [1, 0]], 600, 3400, 0.006, 422 + v), 0.4]), 1.6),
  'fx-feathers': (sr, v) => layers(sr, 0.4, ...[0, 0.06, 0.13, 0.21].map((at, i): [Float32Array, number, number] => [whoosh(sr, 0.1, [[0, 1300], [1, 2700]], [[0, 0], [0.4, 1], [1, 0]], 0.8, 430 + i + v * 5), 0.8 - i * 0.15, at])),
  'fx-summon': (sr) => layers(sr, 0.9, [sweep(sr, 0.8, [[0, 90], [1, 420]], [[0, 0], [0.7, 1], [1, 0]], 'fm', 3.5, 1.41), 0.7], [whoosh(sr, 0.8, [[0, 300], [1, 2200]], [[0, 0], [0.8, 1], [1, 0]], 1.5, 440), 0.7]),
  'fx-blink': (sr, v) => layers(sr, 0.22, [sweep(sr, 0.09, [[0, 500], [1, 2600 + v * 200]], [[0, 0.3], [0.9, 1], [1, 0]]), 0.6], [sweep(sr, 0.1, [[0, 2400], [1, 600]], [[0, 0.8], [1, 0]]), 0.5, 0.1], [click(sr, 4000, 450 + v), 0.6, 0.09]),
  'fx-howl': (sr) => big(layers(sr, 2.6, [throat(sr, { seconds: 1.9, hz: [[0, 190], [0.18, 400], [0.6, 430], [1, 250]], amp: [[0, 0], [0.12, 1], [0.7, 0.9], [1, 0]], formants: [[520, 760, 5, 1.3], [1050, 1250, 5, 0.6], [2600, 2500, 4, 0.2]], breath: 0.12, growl: [0.12, 27], seed: 3 }), 1], [throat(sr, { seconds: 1.7, hz: [[0, 150], [0.25, 298], [0.6, 320], [1, 190]], amp: [[0, 0], [0.2, 1], [0.7, 0.8], [1, 0]], formants: [[480, 700, 5, 1.2], [1000, 1150, 5, 0.5]], breath: 0.15, growl: [0.2, 22], seed: 9 }), 0.6, 0.12]), 0.5, 2.2),
  'fx-ward-break': (sr, v) => layers(sr, 0.5, [crackle(sr, 0.45, [[0, 400], [0.2, 120], [1, 0]], 1900, 6400, 0.02, 460 + v), 0.6], [click(sr, 3200, 461 + v), 1], [boom(sr, 0.15, 300, 110), 0.6]),
  'fx-taunt': (sr) => layers(sr, 0.5, [throat(sr, { seconds: 0.42, hz: [[0, 120], [0.4, 230], [1, 150]], amp: [[0, 0], [0.15, 1], [1, 0]], formants: [[620, 820, 4, 1.2], [1400, 1200, 4, 0.6]], breath: 0.15, growl: [0.5, 36], seed: 2 }), 1]),
  'fx-boulder-impact': (sr, v) => drive(layers(sr, 0.7, [boom(sr, 0.5, 170 + v * 12, 42), 1.3], [modal(sr, n(sr, 0.15), 260 + v * 24, [[1, 0.6, 0.025], [1.9, 0.5, 0.018], [3.3, 0.4, 0.01]], v), 0.8], [crackle(sr, 0.6, [[0, 300], [0.3, 100], [1, 0]], 260, 1900, 0.009, 470 + v), 0.6], [dust(sr, 0.4, 700, 471 + v), 0.9]), 1.4),
  'fx-collapse': (sr) => big(drive(layers(sr, 2.6, [whoosh(sr, 0.5, [[0, 200], [1, 4000]], [[0, 0], [0.95, 1], [1, 0]], 1.2, 480), 0.7], [boom(sr, 2, 260, 28), 1.4, 0.46], [noiseHit(sr, n(sr, 1.4), 0.22, [['low', 1500, 0.7]], 481), 1, 0.46], [crackle(sr, 1.2, [[0, 200], [1, 0]], 300, 2600, 0.01, 482), 0.5, 0.5]), 1.5), 0.35, 2),
  'fx-reflect': (sr, v) => layers(sr, 0.4, [modal(sr, n(sr, 0.4), 1450 + v * 150, [[1, 0.6, 0.09], [2.02, 0.5, 0.07], [3.4, 0.4, 0.04]], v), 0.7], [sweep(sr, 0.15, [[0, 700], [1, 2300]], [[0, 0.8], [1, 0]]), 0.4], [click(sr, 3600, 490 + v), 0.7]),
  'fx-stone-ring': (sr, v) => layers(sr, 0.6, [crackle(sr, 0.5, [[0, 340], [1, 20]], 280, 1700, 0.012, 500 + v), 0.9], [boom(sr, 0.35, 180, 60), 1], [whoosh(sr, 0.4, [[0, 500], [1, 1600]], [[0, 0.8], [1, 0]], 1, 501 + v), 0.5])
};

/* ---------- You, the run, the menus ---------- */

const story: Partial<Record<SfxName, Recipe>> = {
  hurt: (sr, v) => drive(layers(sr, 0.36, [boom(sr, 0.28, 210 - v * 12, 56), 1.3], [click(sr, 1800, 510 + v), 1], [noiseHit(sr, n(sr, 0.2), 0.03, [['band', 750, 0.6]], 511 + v), 1], [sweep(sr, 0.22, [[0, 420], [1, 140]], [[0, 0.7], [1, 0]], 'square'), 0.18]), 1.6),
  'hurt-ally': (sr, v) => layers(sr, 0.22, [boom(sr, 0.18, 200, 80), 1], [noiseHit(sr, n(sr, 0.12), 0.02, [['band', 900, 0.7]], 520 + v), 0.7]),
  heal: (sr) => chime(sr, 0.6, [A4 + 12, A4 + 19], 0.06, 0.16),
  'pickup-xp': (sr) => layers(sr, 0.22, [bell(sr, 0.22, A4 + 12, 0.055, 0.5), 0.9], [click(sr, 6200, 530), 0.15]),
  'pickup-big': (sr) => layers(sr, 0.45, [bell(sr, 0.4, A4 + 12, 0.1, 0.6), 0.8], [bell(sr, 0.35, A4 + 19, 0.1, 0.4), 0.6, 0.045]),
  'pickup-berry': (sr) => layers(sr, 0.6, [strum(sr, 0.6, [A4, A4 + 7, A4 + 12], 0.045, 0.7), 0.8], [bell(sr, 0.4, A4 + 24, 0.1, 0.2), 0.3, 0.1]),
  'pickup-chest': (sr) => big(layers(sr, 1.9, [drum(sr, 'stomp', 0.9, 1), 0.7], [strum(sr, 1.6, [A4 - 12, A4 - 5, A4, A4 + 2, A4 + 7, A4 + 12], 0.055), 0.8, 0.08], [chime(sr, 1.4, [A4 + 19, A4 + 24, A4 + 31], 0.08, 0.35), 0.4, 0.4]), 0.25),
  'pickup-stardust': (sr) => chime(sr, 0.6, [A4 + 19, A4 + 26, A4 + 31], 0.035, 0.12),
  // The call itself: 1 5 5 6 5.
  'level-up': (sr) => big(layers(sr, 1.8, [strum(sr, 1.6, [A4, A4 + 7, A4 + 9, A4 + 7, A4 + 12], 0.085, 0.95), 0.9], [chime(sr, 1.4, [A4 + 12, A4 + 19, A4 + 24], 0.17, 0.4), 0.45], [boom(sr, 0.4, 150, 55), 0.5], [whoosh(sr, 0.6, [[0, 800], [1, 5200]], [[0, 0], [0.7, 1], [1, 0]], 1, 540), 0.3]), 0.3),
  'card-taken': (sr) => layers(sr, 0.7, [strum(sr, 0.7, [A4 - 12, A4 - 5, A4, A4 + 7], 0.02, 0.9), 0.9], [whoosh(sr, 0.2, [[0, 1000], [1, 4000]], [[0, 0], [0.6, 1], [1, 0]], 1, 550), 0.4]),
  downed: (sr) => big(layers(sr, 2, [boom(sr, 1, 140, 36), 1.2], [strum(sr, 1.8, [A4, A4 - 2, A4 - 5, A4 - 12], 0.16, 0.9), 0.7], [sweep(sr, 1.4, [[0, 440], [1, 98]], [[0, 0.7], [1, 0]]), 0.45]), 0.4, 1.8),
  revived: (sr) => big(layers(sr, 1.7, [strum(sr, 1.5, [A4 - 12, A4 - 5, A4, A4 + 7, A4 + 12], 0.07, 0.9), 0.8], [sweep(sr, 0.9, [[0, 220], [0.4, 440], [1, 440]], [[0, 0], [0.3, 0.7], [1, 0]]), 0.35], [chime(sr, 1.2, [A4 + 12, A4 + 19], 0.12, 0.4), 0.4, 0.3]), 0.35),
  died: (sr) => big(layers(sr, 2.4, [boom(sr, 1.4, 110, 30), 1.2], [sweep(sr, 1.8, [[0, 440], [0.3, 330], [1, 55]], [[0, 0], [0.1, 0.8], [1, 0]]), 0.5], [strum(sr, 2, [A4 - 12, A4 - 14, A4 - 17], 0.3, 0.8), 0.6]), 0.45, 2.2),
  'shard-start': (sr) => big(layers(sr, 2.4, [sweep(sr, 2, [[0, 110], [0.6, 220], [1, 220]], [[0, 0], [0.5, 1], [1, 0]], 'fm', 2.5, 1.5), 0.6], [chime(sr, 2, [A4, A4 + 7, A4 + 14, A4 + 19], 0.22, 0.5), 0.5], [boom(sr, 0.9, 130, 42), 1]), 0.4, 2),
  'shard-done': (sr) => big(layers(sr, 2.8, [drum(sr, 'impact', 1, 2), 0.9], [strum(sr, 2.4, [A4 - 12, A4 - 5, A4, A4 + 7, A4 + 9, A4 + 12], 0.07, 1), 0.8, 0.05], [chime(sr, 2.2, [A4 + 12, A4 + 19, A4 + 21, A4 + 24], 0.14, 0.6), 0.5, 0.1], [crackle(sr, 1, [[0, 200], [1, 0]], 2000, 6800, 0.03, 560), 0.25]), 0.4, 2.2),
  'boss-spawn': (sr) => big(drive(layers(sr, 3, [drum(sr, 'impact', 1, 3), 1.2], [growl(sr, 1, 62, 1.8, 19), 1.4, 0.15], [throat(sr, { seconds: 1.7, hz: [[0, 90], [0.3, 175], [1, 70]], amp: [[0, 0], [0.2, 1], [0.7, 0.8], [1, 0]], formants: [[420, 640, 3, 1.2], [1100, 900, 4, 0.8], [2500, 2100, 3, 0.4]], breath: 0.35, growl: [0.7, 31], seed: 4 }), 1, 0.2], [sweep(sr, 1.8, [[0, 55], [1, 41]], [[0, 0], [0.2, 1], [1, 0]], 'fm', 5, 1.06), 0.7, 0.1]), 1.5), 0.45, 2.4),
  'boss-phase': (sr) => big(drive(layers(sr, 2.6, [drum(sr, 'impact', 1, 4), 1.1], [crackle(sr, 0.9, [[0, 500], [0.3, 200], [1, 0]], 900, 5200, 0.012, 570), 0.7], [growl(sr, 2, 76, 1.2, 25), 1.1, 0.1], [sweep(sr, 1.6, [[0, 1500], [1, 60]], [[0, 0.8], [1, 0]], 'fm', 4, 1.41), 0.5]), 1.5), 0.4, 2),
  'boss-dead': (sr) => big(drive(layers(sr, 4, [boom(sr, 0.5, 240, 50), 1], [boom(sr, 0.5, 220, 46), 1, 0.22], [boom(sr, 0.5, 230, 48), 1, 0.4], [crackle(sr, 1.2, [[0, 300], [1, 200]], 400, 4200, 0.01, 580), 0.6], [drum(sr, 'impact', 1, 5), 1.6, 0.8], [boom(sr, 2.6, 180, 27), 1.2, 0.8], [noiseHit(sr, n(sr, 2.4), 0.5, [['low', 2200, 0.7]], 581, 0.002), 0.9, 0.8], [growl(sr, 3, 95, 1.1, 21), 1, 0.05]), 1.4), 0.45, 2.8),
  'rift-open': (sr) => big(layers(sr, 2.6, [whoosh(sr, 1.6, [[0, 250], [0.6, 3200], [1, 900]], [[0, 0], [0.5, 1], [1, 0]], 1.6, 590), 0.8], [sweep(sr, 2, [[0, 110], [0.4, 330], [1, 220]], [[0, 0], [0.4, 1], [1, 0]], 'fm', 3, 1.5), 0.5], [chime(sr, 2, [A4, A4 + 7, A4 + 12, A4 + 19, A4 + 24], 0.13, 0.6), 0.5, 0.2]), 0.45, 2.4),
  ping: (sr) => layers(sr, 0.6, [bell(sr, 0.5, A4 + 19, 0.14, 0.3), 0.8], [bell(sr, 0.45, A4 + 24, 0.14, 0.3), 0.8, 0.09]),
  heartbeat: (sr) => drum(sr, 'heartbeat', 1, 1),
  riser: (sr) => drum(sr, 'riser', 1, 1),
  'boss-hit': (sr) => drum(sr, 'impact', 1, 6),
  // Menus are wood, string and a little glass.
  'ui-hover': (sr) => layers(sr, 0.1, [bell(sr, 0.1, A4 + 19, 0.02, 0.2), 0.8], [drum(sr, 'rim', 0.5, 1), 0.3]),
  'ui-click': (sr) => layers(sr, 0.28, [filtered(pluck(sr, A4, 0.8, { ...BANJO, length: 0.28, t60: 0.5 }, 3), sr, ['high', 200, 0.7], ['peak', 720, 1.6, 4]), 0.8], [drum(sr, 'rim', 0.8, 2), 0.5]),
  'ui-back': (sr) => layers(sr, 0.3, [filtered(pluck(sr, A4 - 5, 0.7, { ...BANJO, length: 0.28, t60: 0.5 }, 4), sr, ['high', 200, 0.7], ['peak', 720, 1.6, 4]), 0.8], [drum(sr, 'rim', 0.6, 3), 0.4]),
  'ui-ready': (sr) => layers(sr, 0.9, [strum(sr, 0.9, [A4, A4 + 7, A4 + 12], 0.07, 0.9), 0.9], [drum(sr, 'clap', 0.8, 1), 0.3, 0.14]),
  'ui-start': (sr) => big(layers(sr, 2, [strum(sr, 1.8, [A4 - 12, A4 - 5, A4, A4 + 7, A4 + 9, A4 + 7], 0.09, 1), 0.9], [drum(sr, 'stomp', 1, 2), 0.8], [drum(sr, 'stomp', 1, 1), 0.9, 0.54], [chime(sr, 1.4, [A4 + 12, A4 + 19], 0.1, 0.4), 0.35, 0.5]), 0.3),
  'ui-card': (sr) => layers(sr, 0.6, [whoosh(sr, 0.14, [[0, 1200], [1, 4200]], [[0, 0], [0.5, 1], [1, 0]], 1, 600), 0.5], [strum(sr, 0.6, [A4, A4 + 7], 0.05, 0.8), 0.8]),
  'ui-card-epic': (sr) => big(layers(sr, 1.6, [whoosh(sr, 0.3, [[0, 600], [1, 5200]], [[0, 0], [0.8, 1], [1, 0]], 1, 601), 0.6], [chime(sr, 1.4, [A4, A4 + 7, A4 + 14, A4 + 19, A4 + 24], 0.06, 0.45), 0.6, 0.05], [boom(sr, 0.5, 140, 50), 0.8]), 0.35),
  'ui-buy': (sr) => layers(sr, 0.8, [chime(sr, 0.7, [A4 + 12, A4 + 19, A4 + 24], 0.05, 0.16), 0.6], [strum(sr, 0.7, [A4 - 12, A4], 0.03, 0.9), 0.7], [drum(sr, 'tambourine', 0.8, 1), 0.3]),
  'ui-error': (sr) => layers(sr, 0.3, [filtered(sweep(sr, 0.12, [[0, 175], [1, 165]], [[0, 1], [0.8, 0.8], [1, 0]], 'saw'), sr, ['low', 1400, 0.7]), 0.7], [filtered(sweep(sr, 0.14, [[0, 147], [1, 138]], [[0, 1], [0.8, 0.8], [1, 0]], 'saw'), sr, ['low', 1400, 0.7]), 0.7, 0.13])
};

export const RECIPES = { ...heroes, ...foes, ...effects, ...story } as Record<SfxName, Recipe>;
