import { bass, boomChuck, chops, guideLine, pads, roll, swell, tab } from '../players';
import { harmonise, melody, progression, shift, type Note, type Score } from '../score';

const MAJOR = [2, 4, 6, 7, 9, 11, 1];

const FANFARE = `D4q. A4e A4h | B4q. A4e G4h | F#4q. G4e A4q B4q | A4h. A4q |
                 D5q. A4e F#4q A4q | B4q. D5e B4h | E5q. D5e C#5q E5q | D5w`;
const DANCE = `G4e A4e B4q D5h | F#4e G4e A4q D5h | E4e G4e B4q E5q. D5e | C#5q. B4e A4h |
               G4e A4e B4q D5h | F#5q. E5e D5q A4q | B4q. G4e A4q C#5q | D5h. -q`;

/** Dawn. The call in D major at last, then a dance for the summary screen. */
export function victory(): Score {
  const B = 4;
  const intro = 8;
  const bar = (n: number): number => (intro + n) * B;
  const chords = progression('D G D/F# A Bm G A D G D/F# Em A G D/F# G,A D D G D/F# A Bm G A D', B);
  const fanfare = melody(FANFARE, B, 0, 0.78);
  const dance = melody(DANCE, B, 8, 0.72);
  const reprise = melody(FANFARE, B, 16, 0.76);
  return {
    id: 'victory', bpm: 124, barBeats: B, pulse: 2, introBars: intro, loopBars: 16, tonic: 2, minor: false, swing: 0.55, gain: 0,
    stems: [{ name: 'dawn', fade: null }], reverb: { t60: 2, damp: 4800 }, chords,
    parts: [
      { inst: 'guitar', stem: 0, gain: -2, pan: -0.4, send: 0.14, notes: boomChuck(chords, 0, bar(16), B, 0.68, 8) },
      { inst: 'upright', stem: 0, gain: 1, pan: 0, send: 0.06, notes: bass(chords, 0, bar(16), B, 'two', 0.76, 32, 45, MAJOR) },
      { inst: 'fiddle', stem: 0, gain: 1, pan: 0.12, send: 0.28, bite: 0.5, tune: true, notes: [...shift(fanfare, 12), ...reprise] },
      { inst: 'fiddle', stem: 0, gain: -2, pan: 0.42, send: 0.3, bite: 0.4, notes: [...harmonise(shift(fanfare, 12), chords, MAJOR, true, 0.85), ...harmonise(reprise, chords, MAJOR, true, 0.8)] },
      { inst: 'mandolin', stem: 0, gain: 2.5, pan: -0.3, send: 0.2, tune: true, notes: dance },
      { inst: 'mandolin', stem: 0, gain: -3, pan: -0.5, send: 0.16, notes: chops(chords, 0, bar(16), B, [1, 3], 0.11, 0.55) },
      { inst: 'banjo', stem: 0, gain: -2, pan: 0.38, send: 0.14, notes: roll(chords, 0, bar(16), 0.5, ['forward', 'alternating', 'forward', 'backward'], 0.62, 9) },
      { inst: 'theremin', stem: 0, gain: -3, pan: -0.1, send: 0.5, bite: 0.25, notes: [...guideLine(chords.slice(0, 8), 86, 78, 90, 0.5, 4), ...harmonise(dance, chords, MAJOR, false, 0.6)] },
      { inst: 'pad', stem: 0, gain: -1, pan: 0, send: 0.4, notes: pads(chords, 54, 72, 4, 0.5) },
      {
        inst: 'drums', stem: 0, gain: -1.5, pan: 0, send: 0.24,
        notes: [
          ...tab({ impact: 'x' }, 0, 1, 1, 0.7), ...tab({ crash: 'x' }, 0, 1, 1, 0.8), ...tab({ crash: 'x' }, bar(0), bar(0) + 1, 1, 0.5),
          ...tab({ kick: 'x...x..x', stomp: 'x...x...', clap: '..x...x.', tambourine: 'oxoxoxox' }, 0, bar(0) - 4, 0.5, 0.9),
          ...tab({ kick: 'x...x...', snare: '..x.xxxx' }, bar(0) - 4, bar(0), 0.5, 0.8),
          ...tab({ stomp: 'x...x...', brush: '..x...xo', shaker: 'oxoxoxox' }, bar(0), bar(7), 0.5, 0.8),
          ...tab({ stomp: 'x...x...', brush: '..x.xxxx' }, bar(7), bar(8), 0.5, 0.85),
          ...tab({ kick: 'x...x..o', stomp: 'x...x...', clap: '..x...x.', brush: '..x...xo', tambourine: 'oxoxoxox' }, bar(8), bar(15), 0.5, 0.86),
          ...tab({ stomp: 'x...x...', brush: '..x.xxxx' }, bar(15), bar(16), 0.5, 0.85)
        ]
      }
    ]
  };
}

/** The lights stay on in the barn. A slow banjo starts the call and cannot finish it. */
export function defeat(): Score {
  const B = 4;
  const intro = 4;
  const bar = (n: number): number => (intro + n) * B;
  const chords = progression('Dm Gm Dm/F A Dm Bb F/A Gm Dm/F Eb A Dm', B);
  const opening = melody('D4q. A4e A4h | Bb4q. A4e G4h | F4q. E4e D4h | C#4h -h', B, 0, 0.72);
  const drift: Note[] = melody('F4h. E4q | D4h. -q | C4h A3h | Bb3h D4h | F4h. A4q | G4h Eb4h | E4h C#4h | D4w', B, 4, 0.55);
  return {
    id: 'defeat', bpm: 72, barBeats: B, pulse: 2, introBars: intro, loopBars: 8, tonic: 2, minor: true, swing: 0.5, gain: 0,
    stems: [{ name: 'dusk', fade: null }], reverb: { t60: 3.2, damp: 3000 }, chords,
    parts: [
      { inst: 'banjo', stem: 0, gain: 1, pan: 0.12, send: 0.4, echo: 0.12, tune: true, notes: opening },
      { inst: 'guitar', stem: 0, gain: -2, pan: -0.25, send: 0.32, notes: roll(chords, bar(0), bar(8), 0.5, ['sparse', 'alternating'], 0.5, 9, 50, 67) },
      { inst: 'fiddle', stem: 0, gain: -3, pan: 0.2, send: 0.45, bite: 0.15, tune: true, notes: drift },
      { inst: 'theremin', stem: 0, gain: -7, pan: -0.35, send: 0.7, bite: 0.15, notes: guideLine(chords, 81, 72, 86, 0.5, 8) },
      { inst: 'upright', stem: 0, gain: 0, pan: 0, send: 0.12, notes: bass(chords, 0, bar(8), B, 'pedal', 0.62) },
      { inst: 'pad', stem: 0, gain: 0, pan: 0, send: 0.5, notes: swell(pads(chords, 50, 69, 4, 0.5), 0, bar(0), 0.6, 1) },
      { inst: 'drums', stem: 0, gain: -6, pan: 0, send: 0.4, notes: tab({ heartbeat: 'x...............', impact: 'x...............|................|................|................' }, 0, bar(0), 0.25, 0.6) }
    ]
  };
}
