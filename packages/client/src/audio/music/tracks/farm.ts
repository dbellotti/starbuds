import { bass, boomChuck, chops, cut, guideLine, pads, roll, swell, tab } from '../players';
import { harmonise, melody, moveBars, progression, shift, type Note, type Score } from '../score';

const DORIAN = [7, 9, 10, 0, 2, 4, 5];

const A1 = `G4q. D5e D5e C5e D5q | E5q. D5e C5q G4q | Bb4q. C5e D5e C5e Bb4e G4e | A4q. G4e F4h |
            G4q. D5e D5e F5e D5q | E5e F5e G5q E5q C5q | Eb5q. D5e C5q A4q | G4h. -q`;
const A2 = `G4q. D5e D5e C5e D5q | E5q. D5e C5q G4q | Bb4q. C5e D5e C5e Bb4e G4e | A4q. G4e F4h |
            G5q. F5e Eb5q Bb4q | A4q. C5e F5q C5q | D5e C5e Bb4e A4e G4h | -w`;
const LIFT = `Bb4e C5e D5q F5h | A4e Bb4e C5q F5h | G4e A4e Bb4q D5q. C5e | D5q. C5e A4q F#4q |
              Eb5e F5e G5q Eb5h | D5e Eb5e F5q D5h | E5q. D5e C5q E5q | D5h. -q`;

/** Midnight breakdown, G Dorian. The strings still own the place; danger brings the wrong-coloured lights. */
export function farm(): Score {
  const B = 4;
  const bar = (n: number): number => n * B;
  const a1 = 'Gm C/E Gm F Gm C Eb,F Gm';
  const a2 = 'Gm C/E Gm F Eb F Gm Gm';
  const chords = progression(`${a1} ${a2} Bb F/A Gm D/F# Eb Bb/D C D Gm Gm F F Eb Eb D D ${a2}`, B);
  const end = bar(40);
  const tuneA = melody(A1, B, 0, 0.7);
  const tuneA2 = melody(A2, B, 8, 0.74);
  const lift = melody(LIFT, B, 16, 0.72);
  const finale = moveBars(tuneA2, 24, B);
  const fiddleCalls = [
    ...melody('G4e Bb4e D5q. C5e D5q', B, 24, 0.7), ...melody('F4e A4e C5q. Bb4e C5q', B, 26, 0.72),
    ...melody('G4e Bb4e Eb5q. D5e Eb5q', B, 28, 0.76), ...melody('D5e C5e A4e F#4e A4q D5q', B, 30, 0.8)
  ];
  const banjoAnswers = [
    ...melody('G4e A4e Bb4e C5e D5e Bb4e G4q', B, 25, 0.8), ...melody('F4e G4e A4e Bb4e C5e A4e F4q', B, 27, 0.8),
    ...melody('G4e Bb4e C5e D5e Eb5e D5e Bb4q', B, 29, 0.82)
  ];
  const turnaround = (at: number): Note[] => melody('G4s A4s Bb4s C5s D5e Bb4e C5s Bb4s A4s F4s G4q', B, at, 0.78);
  const trem = Array.from({ length: 16 }, (_, i) => ({ t: bar(31) + i * 0.25, d: 0.24, p: 74, v: 0.35 + i * 0.035 }));
  const rolls = [
    ...cut(roll(chords, 0, bar(24), 0.25, ['forward', 'forward', 'backward', 'alternating'], 0.6, 2), bar(15), bar(16)),
    ...roll(chords, bar(32), bar(39), 0.25, ['forward', 'foggy', 'forward', 'backward'], 0.64, 2)
  ];
  // With the fiddle resting, the bed hums the call to itself so quiet stretches still have a tune.
  const hints = [
    ...melody('G3h D4h | E4h. D4q | -w | -h C4q A3q | G3h D4h | E4h G4h | -w | -w', B, 0, 0.5),
    ...melody('-w | -w | -w | -h A3q C4q | Bb3h. G3q | A3h C4h | G3w | -w', B, 8, 0.5),
    ...melody('F4h. D4q | C4w | D4h Bb3h | A3w | G4h. Eb4q | F4h D4h | E4h G4h | F#4h D4h', B, 16, 0.5),
    ...melody('G3h D4h | -w | F3h C4h | -w | G3h Eb4h | -w | A3h D4h | -w', B, 24, 0.5),
    ...melody('G3h D4h | E4h. D4q | -w | -h C4q A3q | Bb3h. G3q | A3h C4h | G3w | -w', B, 32, 0.5)
  ];
  return {
    id: 'farm', bpm: 132, barBeats: B, pulse: 2, introBars: 0, loopBars: 40, tonic: 7, minor: true, swing: 0.5, gain: 0,
    stems: [
      { name: 'bed', fade: null }, { name: 'rhythm', fade: [0.08, 0.35] }, { name: 'lead', fade: [0.32, 0.58] }, { name: 'danger', fade: [0.62, 0.9] }
    ],
    reverb: { t60: 1.6, damp: 4300 }, chords,
    parts: [
      { inst: 'guitar', stem: 0, gain: -2, pan: -0.35, send: 0.16, notes: swell(boomChuck(chords, 0, end, B, 0.6, 21), bar(24), bar(32), 0.75, 1) },
      { inst: 'upright', stem: 0, gain: 0.5, pan: 0, send: 0.06, notes: [...bass(chords, 0, bar(16), B, 'two', 0.72, 32, 45, DORIAN), ...bass(chords, bar(16), bar(24), B, 'walk', 0.72, 32, 45, DORIAN), ...bass(chords, bar(24), bar(32), B, 'pedal', 0.7), ...bass(chords, bar(32), end, B, 'two', 0.76, 32, 45, DORIAN)] },
      { inst: 'pad', stem: 0, gain: -4, pan: 0, send: 0.4, notes: pads(chords, 55, 72, 3, 0.45) },
      { inst: 'mandolin', stem: 0, gain: -3, pan: 0.35, send: 0.4, echo: 0.2, notes: shift(hints, 12) },
      { inst: 'banjo', stem: 1, gain: -1, pan: 0.34, send: 0.12, notes: rolls },
      { inst: 'mandolin', stem: 1, gain: -2, pan: -0.48, send: 0.14, notes: chops(chords, 0, end, B, [1, 3], 0.11, 0.62) },
      {
        inst: 'drums', stem: 1, gain: -1, pan: 0, send: 0.22,
        notes: [
          ...tab({ kick: 'x.......x.......', brush: 'o.oox.ooo.oox.oo', stomp: 'x...............|................' }, 0, bar(7), 0.25, 0.8),
          ...tab({ kick: 'x.......x...x...', brush: 'o.oox.oox.x.xxxx' }, bar(7), bar(8), 0.25, 0.8),
          ...tab({ kick: 'x.......x.......', brush: 'o.oox.ooo.oox.oo', stomp: 'x.......x.......', shaker: 'o.x.o.x.o.x.o.x.' }, bar(8), bar(15), 0.25, 0.84),
          ...tab({ stomp: 'x...x...x.x.x...', clap: '....x.......x.x.' }, bar(15), bar(16), 0.25, 0.9),
          ...tab({ kick: 'x.....x.x.......', brush: 'o.oox.ooo.oox.oo', clap: '....x.......x...', shaker: 'o.x.o.x.o.x.o.x.' }, bar(16), bar(23), 0.25, 0.86),
          ...tab({ kick: 'x.......x.......', brush: 'x.xxx.xxxxxxxxxx' }, bar(23), bar(24), 0.25, 0.86),
          ...tab({ stomp: 'x.......x.......|x.......x.x.....', clap: '....o.......x...', shaker: 'o...o...o...o...' }, bar(24), bar(31), 0.25, 0.8),
          ...swell(tab({ brush: 'xoxoxoxoxoxoxoxo', stomp: 'x...x...x...x...' }, bar(31), bar(32), 0.25, 0.9), bar(31), bar(32), 0.5, 1.1),
          ...tab({ kick: 'x.....x.x.......', brush: 'o.oox.ooo.oox.oo', clap: '....x.......x...', stomp: 'x.......x.......', shaker: 'o.x.o.x.o.x.o.x.' }, bar(32), bar(39), 0.25, 0.9),
          ...tab({ stomp: 'x...x...x.x.x...', clap: '....x.......x.x.', brush: '............xxxx' }, bar(39), end, 0.25, 0.9)
        ]
      },
      { inst: 'fiddle', stem: 2, gain: 1, pan: 0.12, send: 0.24, bite: 0.6, tune: true, notes: [...tuneA, ...tuneA2, ...fiddleCalls, ...finale] },
      { inst: 'fiddle', stem: 2, gain: -4, pan: 0.42, send: 0.28, bite: 0.5, notes: [...harmonise(tuneA2, chords, DORIAN, true, 0.8), ...harmonise(finale, chords, DORIAN, true, 0.85)] },
      { inst: 'mandolin', stem: 2, gain: 2.5, pan: -0.3, send: 0.2, tune: true, notes: [...lift, ...trem] },
      { inst: 'fiddle', stem: 2, gain: -5, pan: 0.3, send: 0.35, bite: 0.2, notes: harmonise(lift, chords, DORIAN, true, 0.7) },
      { inst: 'banjo', stem: 2, gain: 2, pan: 0.25, send: 0.14, tune: true, notes: [...turnaround(15), ...banjoAnswers, ...turnaround(39)] },
      { inst: 'abass', stem: 3, gain: -2, pan: 0, send: 0.04, notes: bass(chords, 0, end, B, 'drive', 0.7, 32, 44) },
      { inst: 'theremin', stem: 3, gain: -4, pan: -0.35, send: 0.55, echo: 0.2, notes: guideLine(chords, 77, 70, 84, 0.6, 16) },
      { inst: 'stab', stem: 3, gain: 1, pan: 0.2, send: 0.25, notes: chops(chords, 0, end, B, [0, 1.5, 2.5], 0.2, 0.62, 58, 74) },
      {
        inst: 'drums', stem: 3, gain: -2, pan: 0, send: 0.2,
        notes: [
          ...tab({ 'kick-heavy': 'x...x...x...x...', 'snare-heavy': '....x.......x...', hat: '..x...x...x...x.' }, 0, bar(24), 0.25, 0.85),
          ...tab({ 'tom-low': 'x..x..x.x..x..x.', 'tom-mid': '..............xx' }, bar(24), bar(31), 0.25, 0.8),
          ...swell(tab({ 'snare-heavy': 'xxxxxxxxxxxxxxxx' }, bar(31), bar(32), 0.25, 0.8), bar(31), bar(32), 0.35, 1.1),
          ...tab({ 'kick-heavy': 'x...x...x...x...', 'snare-heavy': '....x.......x...', hat: '..x...x...x...x.' }, bar(32), end, 0.25, 0.9),
          ...[0, 16, 32].flatMap((n) => tab({ crash: 'x' }, bar(n), bar(n) + 1, 1, 0.8))
        ]
      }
    ]
  };
}
