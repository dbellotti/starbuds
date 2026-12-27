import { arpeggio, bass, chops, cut, guideLine, pads, roll, swell, tab } from '../players';
import { harmonise, melody, progression, shift, type Score } from '../score';

const MINOR = [2, 4, 5, 7, 9, 10, 0];

const A1 = `D5q. A5e A5h | Bb5q. A5e G5h | F5q. G5e A5q D5q | G5q. F5e Eb5h |
            D5q. A5e A5h | D6q. Bb5e F5h | G5q Bb5q Eb5h | C#5h E5h`;
const A2 = `D5q. A5e A5h | Bb5q. A5e G5h | F5q. G5e A5q D5q | G5q. F5e Eb5h |
            F5q. D5e Bb4h | E5q. G5e C5h | D5w | -w`;
/** The title tune, unchanged: the last warm thing out here. */
const MEMORY = `D4q. A4e A4h | B4q. A4e G4h | F4q. G4e A4q D4q | E4h. C4q | D5q. C5e Bb4q F4q | G4q. F4e E4q C4q | D4h. E4q | C#4w`;
const CLIMB = `D5h F5h | E5h G5h | A5h. F5q | A5h C6h | Bb5h. G5q | F5h D5h | G5h. F5q | E5h C#5h`;

/** Impact site. Synths have won; in the middle a lone banjo remembers how the song used to go. */
export function crater(): Score {
  const B = 4;
  const bar = (n: number): number => n * B;
  const chords = progression('Dm Gm/D Dm Eb Dm Bb Eb A Dm Gm/D Dm Eb Bb C Dm Dm Dm G/B Dm/F C Bb C Dm A Bb C Dm F Gm Bb Eb A Dm Eb/D Dm Eb,A', B);
  const end = bar(36);
  const a1 = melody(A1, B, 0, 0.68);
  const a2 = melody(A2, B, 8, 0.72);
  const climb = melody(CLIMB, B, 24, 0.76);
  const memory = melody(MEMORY, B, 16, 0.86);
  const tag = [...melody('D5q. A5e A5h | Bb5h G5h | D5q. A5e A5h | G5h C#5h', B, 32, 0.7)];
  return {
    id: 'crater', bpm: 116, barBeats: B, pulse: 2, introBars: 0, loopBars: 36, tonic: 2, minor: true, swing: 0.5, gain: 0,
    stems: [
      { name: 'bed', fade: null }, { name: 'rhythm', fade: [0.08, 0.35] }, { name: 'lead', fade: [0.32, 0.58] }, { name: 'danger', fade: [0.62, 0.9] }
    ],
    reverb: { t60: 2.9, damp: 3400, spring: true }, chords,
    parts: [
      { inst: 'pad', stem: 0, gain: 0, pan: 0, send: 0.4, notes: pads(chords, 50, 69, 4, 0.55) },
      { inst: 'abass', stem: 0, gain: -4, pan: 0, send: 0.05, open: 0.6, notes: bass(chords, 0, end, B, 'pedal', 0.6, 31, 43) },
      { inst: 'arp', stem: 0, gain: -1, pan: 0.3, send: 0.35, echo: 0.3, open: 0.65, notes: cut(arpeggio(chords, 0, end, 0.5, [0, 2, 3, 1, 4, 3, 2, 1], 0.48, 57, 74), bar(16), bar(20)) },
      { inst: 'banjo', stem: 0, gain: 3, pan: -0.15, send: 0.34, echo: 0.14, tune: true, notes: memory },
      { inst: 'banjo', stem: 1, gain: -4, pan: -0.42, send: 0.3, notes: [...roll(chords, bar(8), bar(15), 0.5, ['sparse'], 0.55, 9), ...roll(chords, bar(24), bar(32), 0.25, ['forward', 'foggy'], 0.5, 9)] },
      { inst: 'arp', stem: 1, gain: 1, pan: -0.3, send: 0.22, notes: [...arpeggio(chords, 0, bar(16), 0.25, [0, 1, 2, 3, 1, 2, 3, 4], 0.52, 50, 68), ...arpeggio(chords, bar(24), end, 0.25, [0, 2, 4, 2, 1, 3, 5, 3], 0.56, 50, 68)] },
      {
        inst: 'drums', stem: 1, gain: 0, pan: 0, send: 0.26,
        notes: [
          ...tab({ kick: 'x.....x...x.....', snare: '........x.......', hat: 'x.o.x.o.x.o.x.oo', shaker: '..x...x...x...x.' }, 0, bar(7), 0.25, 0.86),
          ...tab({ kick: 'x.....x...x.....', snare: '........x...x.xx', 'tom-mid': '..............x.' }, bar(7), bar(8), 0.25, 0.86),
          ...tab({ kick: 'x.....x...x..x..', snare: '........x.......', hat: 'x.o.x.o.x.o.x.oo', stomp: 'x...............', clap: '........x.......' }, bar(8), bar(15), 0.25, 0.9),
          ...tab({ kick: 'x.......', clap: '....x...' }, bar(15), bar(16), 0.5, 0.8),
          ...tab({ heartbeat: 'x...............', 'brush-sweep': '........x.......' }, bar(16), bar(20), 0.25, 0.7),
          ...tab({ heartbeat: 'x.......x.......', 'brush-sweep': '....x.......x...' }, bar(20), bar(23), 0.25, 0.8),
          ...swell(tab({ 'tom-low': 'x.x.x.x.x.x.xxxx', snare: '........o.o.oooo' }, bar(23), bar(24), 0.25, 0.9), bar(23), bar(24), 0.4, 1.1),
          ...tab({ kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', shaker: 'o.o.o.o.o.o.o.o.' }, bar(24), bar(31), 0.25, 0.92),
          ...tab({ kick: 'x...x...x...x...', snare: '....x...x.x.xxxx' }, bar(31), bar(32), 0.25, 0.92),
          ...tab({ kick: 'x.....x...x.....', snare: '........x.......', hat: 'x.o.x.o.x.o.x.oo' }, bar(32), bar(35), 0.25, 0.9),
          ...tab({ kick: 'x...x...x...x.x.', 'tom-high': 'x.x.............', 'tom-mid': '....x.x.........', 'tom-low': '........x.x.xxxx' }, bar(35), end, 0.25, 0.86)
        ]
      },
      { inst: 'theremin', stem: 2, gain: 1.5, pan: 0.1, send: 0.45, echo: 0.2, bite: 0.5, tune: true, notes: [...a1, ...a2, ...climb, ...tag] },
      { inst: 'lead', stem: 2, gain: -2, pan: -0.2, send: 0.3, notes: [...shift(a2, -12, 0.85), ...shift(climb, -12, 0.9)] },
      { inst: 'fiddle', stem: 2, gain: -3, pan: 0.42, send: 0.4, bite: 0.6, notes: harmonise(climb, chords, MINOR, true, 0.8) },
      { inst: 'theremin', stem: 2, gain: -6, pan: 0.45, send: 0.7, bite: 0.2, notes: guideLine(chords.filter((c) => c.t >= bar(16) && c.t < bar(24)), 77, 72, 84, 0.45, 8) },
      { inst: 'abass', stem: 3, gain: -1, pan: 0, send: 0.04, open: 1.4, notes: bass(chords, 0, end, B, 'octave', 0.74, 31, 43).flatMap((n) => [{ ...n, d: 0.2 }, { ...n, t: n.t + 0.25, d: 0.2, v: n.v * 0.7 }]) },
      { inst: 'choir', stem: 3, gain: 2.5, pan: 0, send: 0.5, notes: pads(chords, 60, 77, 4, 0.6) },
      { inst: 'stab', stem: 3, gain: 1, pan: 0.2, send: 0.3, open: 1.2, notes: chops(chords, 0, end, B, [0, 0.75, 1.5, 2.75], 0.16, 0.64, 57, 74) },
      {
        inst: 'drums', stem: 3, gain: -1.5, pan: 0, send: 0.24,
        notes: [
          ...tab({ 'kick-heavy': 'x..x..x.x..x..x.', 'snare-heavy': '....x.......x...', 'hat-open': '..x...x...x...x.' }, 0, bar(16), 0.25, 0.85),
          ...tab({ 'tom-low': 'x..x..x.x..x..x.', 'tom-high': '...............x' }, bar(16), bar(23), 0.25, 0.75),
          ...swell(tab({ 'snare-heavy': 'xxxxxxxxxxxxxxxx' }, bar(23), bar(24), 0.25, 0.85), bar(23), bar(24), 0.3, 1.1),
          ...tab({ 'kick-heavy': 'x.x.x...x.x.x...', 'snare-heavy': '....x.......x..o', 'hat-open': '..x...x...x...x.' }, bar(24), end, 0.25, 0.9),
          ...[0, 8, 24, 32].flatMap((n) => tab({ crash: 'x' }, bar(n), bar(n) + 1, 1, 0.8))
        ]
      }
    ]
  };
}
