import { arpeggio, bass, boomChuck, chops, cut, guideLine, pads, roll, swell, tab } from '../players';
import { harmonise, melody, progression, type Score } from '../score';

const DORIAN = [9, 11, 0, 2, 4, 6, 7];

const A1 = `A4q. E5q. E5h. | F#5q. E5q. D5h. | C5q D5e E5q. A4h. | B4h. G4h. |
            A4q. E5q. E5q. G5q. | A5q. F#5q. D5h. | C5q. F5q. A5q. G5q. | G#5h. E5h.`;
const A2 = `A4q. E5q. E5h. | F#5q. E5q. D5h. | C5q D5e E5q. A4h. | B4h. G4h. |
            A5q. A5q G5e F5q. C5q. | D5q. D5q C5e B4q. G4q. | A4w. | -w.`;
const B1 = `E5h. G5h. | D5h. B4q. D5q. | F5h. D5h. | C5h. A4q. C5q. |
            F5h. C5q. Ab4q. | E5h. C5q. G4q. | D#5h. B4q. A4q. | G#4h. B4h.`;

/** The orchard leans. 12/8 lilt, strings and synths trading lines, bass sinking by semitones in the middle. */
export function wood(): Score {
  const B = 6;
  const bar = (n: number): number => n * B;
  const chords = progression(
    'Am D/F# Am/C G/B Am D F E Am D/F# Am/C G/B F G Am Am C G/B Bb F/A Fm/Ab C/G B7/F# E Am Am F/A F/A D/A D/A E7 E7', B
  );
  const end = bar(32);
  const a1 = melody(A1, B, 0, 0.66);
  const a2 = melody(A2, B, 8, 0.7);
  const bridge = melody(B1, B, 16, 0.7);
  const calls = [
    ...melody('A4e B4e C5e E5q. E5e D5e C5e A4q.', B, 24, 0.76), ...melody('A4e B4e C5e F5q. F5e E5e C5e A4q.', B, 26, 0.78),
    ...melody('A4e B4e D5e F#5q. F#5e E5e D5e A4q.', B, 28, 0.8), ...melody('G#4e B4e D5e E5q. D5e B4e G#4e E4q.', B, 30, 0.84)
  ];
  const answers = [
    ...melody('E5h. A5h.', B, 25, 0.62), ...melody('C5h. F5h.', B, 27, 0.66), ...melody('D5h. A5h.', B, 29, 0.7), ...melody('B4h. G#5h.', B, 31, 0.74),
    ...melody('-h. E5q. A5q.', B, 14, 0.55), ...melody('F#5q. E5q. -h.', B, 15, 0.55)
  ];
  return {
    id: 'wood', bpm: 150, barBeats: B, pulse: 1.5, introBars: 0, loopBars: 32, tonic: 9, minor: true, swing: 0.5, gain: 0,
    stems: [
      { name: 'bed', fade: null }, { name: 'rhythm', fade: [0.08, 0.35] }, { name: 'lead', fade: [0.32, 0.58] }, { name: 'danger', fade: [0.62, 0.9] }
    ],
    reverb: { t60: 2.3, damp: 3600 }, chords,
    parts: [
      { inst: 'mandolin', stem: 0, gain: -1, pan: 0.36, send: 0.3, notes: arpeggio(chords, 0, end, 0.5, [0, 2, 1, 3, 2, 1, 0, 2, 3, 2, 1, 2], 0.5, 57, 76) },
      { inst: 'upright', stem: 0, gain: 0.5, pan: 0, send: 0.08, notes: [...bass(chords, 0, bar(16), B, 'jig', 0.7, 32, 45, DORIAN), ...bass(chords, bar(16), bar(24), B, 'pedal', 0.74), ...bass(chords, bar(24), end, B, 'jig', 0.68, 32, 45, DORIAN)] },
      { inst: 'pad', stem: 0, gain: -1, pan: 0, send: 0.45, notes: pads(chords, 53, 71, 4, 0.5) },
      { inst: 'fiddle', stem: 0, gain: -10, pan: -0.5, send: 0.5, bite: 0.1, notes: guideLine(chords.filter((c) => c.t < bar(24)), 64, 57, 69, 0.4, 12) },
      { inst: 'guitar', stem: 1, gain: -3, pan: -0.4, send: 0.16, notes: cut(boomChuck(chords, 0, end, B, 0.6, 33), bar(16), bar(20)) },
      { inst: 'arp', stem: 1, gain: 0, pan: -0.25, send: 0.3, echo: 0.25, notes: [...swell(arpeggio(chords, bar(8), bar(16), 0.5, [0, 1, 2, 3, 2, 1], 0.5, 57, 74), bar(8), bar(16), 0.4, 1), ...arpeggio(chords, bar(16), end, 0.5, [4, 2, 1, 3, 2, 0], 0.55, 57, 72)] },
      {
        inst: 'drums', stem: 1, gain: -1, pan: 0, send: 0.25,
        notes: [
          ...tab({ kick: 'x.....x....o', brush: '...x.o...x.o', shaker: 'xooxooxooxoo' }, 0, bar(7), 0.5, 0.8),
          ...tab({ kick: 'x.....x.....', brush: '...x.xx.xxxx' }, bar(7), bar(8), 0.5, 0.85),
          ...tab({ kick: 'x....ox....o', brush: '...x.o...x.o', shaker: 'xooxooxooxoo', stomp: 'x.....x.....', rim: '..o..o..o..o' }, bar(8), bar(15), 0.5, 0.84),
          ...tab({ stomp: 'x.....x.x.x.', clap: '...x.....x.x' }, bar(15), bar(16), 0.5, 0.9),
          ...tab({ 'tom-low': 'x....o......', 'tom-mid': '......x....o', rim: '...x.....x..', shaker: 'xooxooxooxoo' }, bar(16), bar(23), 0.5, 0.78),
          ...swell(tab({ 'tom-low': 'x..x..x..x..', 'tom-mid': '.xx.xx.xx.xx' }, bar(23), bar(24), 0.5, 0.8), bar(23), bar(24), 0.6, 1.1),
          ...tab({ kick: 'x....ox....o', brush: '...x.o...x.o', clap: '.........x..', shaker: 'xooxooxooxoo', stomp: 'x.....x.....' }, bar(24), bar(31), 0.5, 0.88),
          ...tab({ stomp: 'x..x..x..x..', brush: '...x.xxxxxxx', clap: '.........x.x' }, bar(31), end, 0.5, 0.9)
        ]
      },
      { inst: 'fiddle', stem: 2, gain: 0.5, pan: 0.14, send: 0.32, bite: 0.5, tune: true, notes: [...a1, ...a2, ...calls] },
      { inst: 'fiddle', stem: 2, gain: -4, pan: 0.45, send: 0.34, bite: 0.4, notes: harmonise(a2, chords, DORIAN, true, 0.8) },
      { inst: 'theremin', stem: 2, gain: 1.5, pan: -0.15, send: 0.5, echo: 0.16, tune: true, notes: [...answers, ...bridge] },
      { inst: 'banjo', stem: 2, gain: -1, pan: 0.4, send: 0.16, notes: [...roll(chords, bar(8), bar(15), 0.5, ['jig'], 0.6, 4), ...roll(chords, bar(24), bar(32), 0.5, ['jig'], 0.66, 4)] },
      { inst: 'abass', stem: 3, gain: -1.5, pan: 0, send: 0.04, open: 0.85, notes: bass(chords, 0, end, B, 'drive', 0.68, 32, 44).map((n, i) => (i % 3 === 0 ? { ...n, v: Math.min(1, n.v * 1.2) } : { ...n, v: n.v * 0.8 })) },
      { inst: 'choir', stem: 3, gain: 2, pan: 0, send: 0.45, notes: pads(chords, 62, 79, 3, 0.55) },
      { inst: 'stab', stem: 3, gain: 0, pan: 0.25, send: 0.3, notes: chops(chords, 0, end, B, [0, 2.5, 4.5], 0.2, 0.6, 57, 73) },
      { inst: 'theremin', stem: 3, gain: -4, pan: 0.4, send: 0.6, bite: 0.6, notes: guideLine(chords.filter((c) => c.t < bar(24)), 76, 69, 83, 0.55, 24) },
      {
        inst: 'drums', stem: 3, gain: -2, pan: 0, send: 0.24,
        notes: [
          ...tab({ 'kick-heavy': 'x..x..x..x..', 'snare-heavy': '...x.....x..', hat: 'xooxooxooxoo' }, 0, bar(16), 0.5, 0.85),
          ...tab({ 'kick-heavy': 'x.....x...x.', 'snare-heavy': '.........x..', 'tom-low': '...x.xo..x.x' }, bar(16), bar(23), 0.5, 0.85),
          ...swell(tab({ 'snare-heavy': 'xoxxoxxoxxxx' }, bar(23), bar(24), 0.5, 0.85), bar(23), bar(24), 0.5, 1.1),
          ...tab({ 'kick-heavy': 'x..x..x..x..', 'snare-heavy': '...x.....x..', hat: 'xooxooxooxoo' }, bar(24), end, 0.5, 0.9),
          ...[0, 8, 16, 24].flatMap((n) => tab({ crash: 'x' }, bar(n), bar(n) + 1, 1, 0.75))
        ]
      }
    ]
  };
}
