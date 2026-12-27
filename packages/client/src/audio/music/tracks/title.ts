import { arpeggio, bass, boomChuck, cut, guideLine, pads, roll, swell, tab } from '../players';
import { harmonise, melody, progression, shift, type Note, type Score } from '../score';
import { TITLE_CHORDS as C, TITLE_TUNE as T } from './theme';

const DORIAN = [2, 4, 5, 7, 9, 11, 0];

/** Warm porch at midnight; something in the field answers. */
export function title(): Score {
  const B = 4;
  const intro = 2;
  const bar = (n: number): number => (intro + n) * B;
  const chords = [...progression('D5 Dm', B), ...progression(`${C.a1} ${C.a2} ${C.b} ${C.a3}`, B, intro)];
  const loop = chords.slice(2);
  const end = bar(32);

  // Four choruses, four storytellers: guitar, fiddle, theremin, everyone.
  const guitarTune = melody(T.a1, B, intro, 0.8);
  const fiddleTune = melody(T.a2, B, intro + 8, 0.66);
  const thereminTune = melody(T.b, B, intro + 16, 0.68);
  const last = melody(T.a2, B, intro + 24, 0.74);
  const answer = melody('-q A4e B4e A4q. G4e | A4h. -q', B, intro + 15, 0.5).filter((n) => n.t < bar(16));

  const banjo: Note[] = [
    ...melody('D4e A4e D5e A4e F4e A4e D5e A4e | D4e A4e D5e A4e F4e A4e -q', B, 0, 0.5),
    ...cut(roll(loop, bar(0), bar(8), 0.5, ['sparse'], 0.4, 9), bar(7), bar(8)),
    ...roll(loop, bar(8), bar(16), 0.5, ['sparse', 'alternating'], 0.46, 9),
    ...swell(roll(loop, bar(16), bar(24), 0.5, ['forward', 'forward', 'forward', 'backward'], 0.5, 9), bar(16), bar(24), 0.8, 1.1),
    ...roll(loop, bar(24), bar(30), 0.5, ['forward', 'foggy'], 0.55, 9),
    ...melody('D4e A4e D5e A4e F4q -q | D4e? A4e? D5e? A4e? E4q? -q', B, intro + 30, 0.5)
  ];
  const strums = swell(boomChuck(loop, bar(8), bar(30), B, 0.5, 3), bar(8), bar(24), 0.75, 1);

  return {
    id: 'title', bpm: 92, barBeats: B, pulse: 2, introBars: intro, loopBars: 32, tonic: 2, minor: true, swing: 0.53, gain: 0,
    stems: [{ name: 'song', fade: null }], reverb: { t60: 2.6, damp: 4200 }, chords,
    parts: [
      { inst: 'pad', stem: 0, gain: -1, pan: 0, send: 0.35, notes: [...pads(chords.slice(0, 2), 50, 69, 3, 0.4), ...swell(pads(loop, 53, 72, 4, 0.5), bar(0), bar(20), 0.7, 1)] },
      { inst: 'guitar', stem: 0, gain: 1, pan: -0.18, send: 0.26, tune: true, notes: guitarTune },
      { inst: 'guitar', stem: 0, gain: -6, pan: -0.4, send: 0.2, notes: strums },
      { inst: 'banjo', stem: 0, gain: -3.5, pan: 0.42, send: 0.24, notes: banjo },
      { inst: 'fiddle', stem: 0, gain: 0, pan: 0.16, send: 0.34, bite: 0.3, tune: true, notes: [...fiddleTune, ...last] },
      { inst: 'fiddle', stem: 0, gain: -5, pan: 0.5, send: 0.4, bite: 0.2, notes: harmonise(last, loop, DORIAN, true, 0.8) },
      { inst: 'fiddle', stem: 0, gain: -9, pan: -0.5, send: 0.4, bite: 0.15, notes: guideLine(loop.filter((c) => c.t >= bar(16) && c.t < bar(24)), 65, 58, 70, 0.5) },
      { inst: 'theremin', stem: 0, gain: 0, pan: -0.12, send: 0.5, echo: 0.16, tune: true, notes: [...shift(answer, 12), ...thereminTune, ...shift(last, 12, 0.72)] },
      { inst: 'upright', stem: 0, gain: 0, pan: 0, send: 0.08, notes: [...bass(loop, bar(0), bar(8), B, 'pedal', 0.55), ...bass(loop, bar(8), end, B, 'two', 0.68, 32, 45, DORIAN)] },
      { inst: 'arp', stem: 0, gain: -9, pan: 0.3, send: 0.5, echo: 0.3, open: 0.7, notes: swell(arpeggio(loop, bar(16), bar(30), 0.25, [0, 2, 1, 3, 4, 3, 1, 2], 0.4, 62, 79), bar(16), bar(26), 0.3, 1) },
      {
        inst: 'drums', stem: 0, gain: -4, pan: 0, send: 0.3,
        notes: [
          ...tab({ 'brush-sweep': 'x...x...', stomp: 'x.......' }, bar(8), bar(16), 0.5, 0.6),
          ...tab({ brush: '..x...x.', 'brush-sweep': 'x...x...', kick: 'x...x..o', shaker: 'oxoxoxox' }, bar(16), bar(23), 0.5, 0.7),
          ...tab({ brush: '..x.xoxx', kick: 'x...x...', 'tom-mid': '......x.' }, bar(23), bar(24), 0.5, 0.7),
          ...tab({ brush: '..x...x.|..x...xo', kick: 'x..ox...', shaker: 'oxoxoxox', stomp: 'x...x...' }, bar(24), bar(30), 0.5, 0.78),
          ...tab({ crash: 'x' }, bar(24), bar(24) + 0.5, 0.5, 0.4), ...tab({ crash: 'x' }, bar(16), bar(16) + 0.5, 0.5, 0.3),
          ...tab({ 'brush-sweep': 'x...x...' }, bar(30), end, 0.5, 0.5)
        ]
      }
    ]
  };
}
