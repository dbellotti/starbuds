import { bass, boomChuck, chops, cut, pads, roll, tab } from '../players';
import { harmonise, melody, progression, shift, type Score } from '../score';

const MAJOR = [7, 9, 11, 0, 2, 4, 6];

const A1 = `G4q. D5e D5h | E5q. D5e B4h | G4q A4q C5q. A4e | A4h. D4q |
            G4q. D5e D5q B4q | E5q. G5e E5h | E5q C5q A4q D5q | G4h. -q`;
const A2 = `G4q. D5e D5h | E5q. D5e B4q G4q | C5q. D5e E5q C5q | D5h. -q |
            B4e D5e G5q. D5e B4q | E5e G5e E5q D5q B4q | C5q E5q D5q F#4q | G4h. -q`;
const B1 = `E5e E5e D5q C5q E5q | D5q. B4e G4h | C5e C5e B4q A4q C5q | A4q. F#4e D4h |
            E5e E5e G5q E5q C5q | D5q. E5e D5q B4q | C#5q. B4e A4q C#5q | D5q C5q A4q F#4q`;

/** Porch groove: everyone is tuning up, nobody is worried yet. The call in a sunny major. */
export function lobby(): Score {
  const B = 4;
  const bar = (n: number): number => n * B;
  const a = 'G Em C D G Em C,D G';
  const a2 = 'G Em C D G Em C,D G';
  const chords = progression(`${a} ${a2} C G/B Am D C G/B A7 D7 ${a2}`, B);
  const banjoTune = melody(A1, B, 0, 0.74);
  const fiddleTune = melody(A2, B, 8, 0.62);
  const mandolinTune = melody(B1, B, 16, 0.72);
  const out = melody(A2, B, 24, 0.68);
  const answers = [
    ...melody('-h -e D5e B4e G4e', B, 7, 0.5), ...melody('-h -e B4e D5e G5e', B, 15, 0.5), ...melody('-h G5e? D5e B4e G4e', B, 31, 0.55)
  ];
  return {
    id: 'lobby', bpm: 104, barBeats: B, pulse: 2, introBars: 0, loopBars: 32, tonic: 7, minor: false, swing: 0.6, gain: 0,
    stems: [{ name: 'porch', fade: null }], reverb: { t60: 1.5, damp: 4600 }, chords,
    parts: [
      { inst: 'guitar', stem: 0, gain: -2.5, pan: -0.38, send: 0.14, notes: cut(boomChuck(chords, 0, bar(32), B, 0.62, 11), bar(15), bar(16)) },
      { inst: 'guitar', stem: 0, gain: -2, pan: -0.38, send: 0.14, notes: melody('G4q -q D4e E4e F#4q', B, 15, 0.6) },
      { inst: 'upright', stem: 0, gain: 0.5, pan: 0, send: 0.06, notes: [...bass(chords, 0, bar(16), B, 'two', 0.72, 32, 45, MAJOR), ...bass(chords, bar(16), bar(24), B, 'walk', 0.7, 32, 45, MAJOR), ...bass(chords, bar(24), bar(32), B, 'two', 0.75, 32, 45, MAJOR)] },
      { inst: 'banjo', stem: 0, gain: 0, pan: 0.32, send: 0.16, tune: true, notes: [...banjoTune, ...answers] },
      { inst: 'banjo', stem: 0, gain: -6, pan: 0.36, send: 0.16, notes: [...roll(chords, bar(8), bar(15), 0.5, ['forward', 'alternating'], 0.5, 2), ...roll(chords, bar(16), bar(31), 0.5, ['alternating', 'forward', 'foggy', 'backward'], 0.5, 2)] },
      { inst: 'fiddle', stem: 0, gain: -0.5, pan: -0.15, send: 0.28, bite: 0.35, tune: true, notes: [...fiddleTune, ...out] },
      { inst: 'mandolin', stem: 0, gain: 1, pan: -0.42, send: 0.2, tune: true, notes: mandolinTune },
      { inst: 'mandolin', stem: 0, gain: -3, pan: -0.5, send: 0.18, notes: [...harmonise(out, chords, MAJOR, true, 0.8), ...chops(chords, 0, bar(16), B, [1, 3], 0.12, 0.42)] },
      // The field joins in, politely, for one phrase.
      { inst: 'theremin', stem: 0, gain: -7, pan: 0.5, send: 0.6, echo: 0.2, bite: 0.2, notes: shift(melody('-h. D4q | E4h. D4q | B3h. -q', B, 27, 0.5), 24) },
      { inst: 'pad', stem: 0, gain: -7, pan: 0, send: 0.4, notes: pads(chords.filter((c) => c.t >= bar(16)), 55, 72, 3, 0.45) },
      {
        inst: 'drums', stem: 0, gain: -3, pan: 0, send: 0.24,
        notes: [
          ...tab({ stomp: 'x...o...', shaker: 'oxoxoxox', brush: '..x...x.' }, 0, bar(15), 0.5, 0.72),
          ...tab({ stomp: 'x.......', brush: '..x.xoxx' }, bar(15), bar(16), 0.5, 0.72),
          ...tab({ kick: 'x...x..o', brush: '..x...x.|..x..ox.', shaker: 'oxoxoxox', rim: '.....o..|........' }, bar(16), bar(23), 0.5, 0.75),
          ...tab({ kick: 'x...x...', brush: 'o.x.xxxx' }, bar(23), bar(24), 0.5, 0.75),
          ...tab({ stomp: 'x...x...', clap: '..x...x.', brush: '..x...xo', shaker: 'oxoxoxox', tambourine: '..o...o.' }, bar(24), bar(31), 0.5, 0.78),
          ...tab({ stomp: 'x...x...', brush: '..x.....' }, bar(31), bar(32), 0.5, 0.7)
        ]
      }
    ]
  };
}
