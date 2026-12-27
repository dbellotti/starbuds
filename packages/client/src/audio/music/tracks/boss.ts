import { arpeggio, bass, boomChuck, chops, cut, guideLine, pads, roll, swell, tab } from '../players';
import { harmonise, melody, progression, shift, type Chord, type ChordSpan, type Note, type Part, type Score } from '../score';
import { BOSS_CHORDS as C, BOSS_TUNE as T } from './theme';

interface Flavour {
  id: string;
  bpm: number;
  /** Semitones from D minor. */
  key: number;
}
const FLAVOURS: Flavour[] = [
  { id: 'boss-howler', bpm: 148, key: -7 },
  { id: 'boss-harvester', bpm: 138, key: -5 },
  { id: 'boss-heart', bpm: 156, key: 0 }
];

const moved = (chord: Chord, by: number): Chord => {
  const up = (pc: number): number => (pc + by + 12) % 12;
  return { name: `${chord.name}~${by}`, root: up(chord.root), bass: up(chord.bass), tones: chord.tones.map(up) };
};

/** One battle hymn, three bands: a possessed hoedown, a machine, and the meteor itself. */
export function boss(stage: number): Score {
  const flavour = FLAVOURS[Math.max(0, Math.min(2, stage))];
  const { key } = flavour;
  const B = 4;
  const intro = 4;
  const bar = (n: number): number => (intro + n) * B;
  const chart = progression(`Dm Dm Eb A ${C.a} ${C.b} ${C.c} ${C.a}`, B);
  const chords: ChordSpan[] = chart.map((s) => ({ ...s, chord: moved(s.chord, key) }));
  const loop = chords.slice(4);
  const end = bar(32);
  const scale = [2, 4, 5, 7, 9, 10, 0].map((pc) => (pc + key + 12) % 12);
  const tune = (text: string, at: number, v: number): Note[] => melody(text, B, intro + at, v, key);

  const a1 = tune(T.a, 0, 0.74);
  const hymn = tune(T.b, 8, 0.78);
  const break1 = tune(T.c, 16, 0.76);
  const a2 = tune(T.a, 24, 0.82);
  const calls = break1.filter((n) => Math.floor((n.t - bar(16)) / B) % 2 === 0 || n.t >= bar(22));
  const replies = break1.filter((n) => !calls.includes(n));
  const riff = melody('D2e D2e A2e Bb2e A2e D2e F2e E2e | D2e D2e A2e D2e C3e A2e F2e E2e | Eb2e Eb2e Bb2e Eb2e G2e Eb2e Bb2e G2e | A2e A2e A2e E2e A2e G2e F2e E2e', B, 0, 0.8, key);
  // The intro stacks up a bar at a time: pulse, riff, climb, silence before the drop.
  const introRiff = swell(riff, 0, 16, 0.6, 1.1).filter((n) => n.t < 15);
  const introRise = melody('-w | -h D4q A4q | Bb4q G4q Eb5q G5q | A5q C#5q! E5q! -q', B, 0, 0.75, key);
  const introDrums = [
    ...tab({ 'kick-heavy': 'x.......x.......', impact: 'x...............' }, 0, 4, 0.25, 0.9),
    ...tab({ 'kick-heavy': 'x...x...x...x...', stomp: '..x...x...x...x.' }, 4, 8, 0.25, 0.9),
    ...swell(tab({ 'kick-heavy': 'x...x...x...x...', 'snare-heavy': 'x.x.x.x.x.x.x.x.' }, 8, 12, 0.25, 0.9), 8, 12, 0.5, 0.9),
    ...tab({ 'snare-heavy': 'xxxxxxxxxxX.....', 'kick-heavy': 'x...x...x.X.....' }, 12, 16, 0.25, 0.95)
  ];
  const crashes = [0, 8, 16, 24].flatMap((n) => tab({ crash: 'x' }, bar(n), bar(n) + 1, 1, 0.85));
  const fill = (n: number): Note[] => tab({ 'tom-high': 'x.xx............', 'tom-mid': '....x.xx........', 'tom-low': '........x.xxx.xx', 'kick-heavy': 'x...x...x...x...' }, bar(n), bar(n + 1), 0.25, 0.85);

  const shared: Part[] = [
    { inst: 'abass', stem: 0, gain: 0, pan: 0, send: 0.04, open: stage === 1 ? 1.5 : 1.1, notes: [...introRiff, ...bass(loop, bar(0), bar(8), B, 'drive', 0.78, 31, 43), ...bass(loop, bar(8), bar(16), B, 'octave', 0.78, 31, 43), ...bass(loop, bar(16), bar(24), B, 'pedal', 0.8, 31, 43), ...bass(loop, bar(24), end, B, 'drive', 0.82, 31, 43)] },
    { inst: 'stab', stem: 0, gain: 1, pan: 0.22, send: 0.22, notes: [...chops(loop, bar(0), bar(8), B, [0, 1.5, 3], 0.22, 0.66, 57, 73), ...chops(loop, bar(24), end, B, [0, 0.75, 1.5, 3], 0.2, 0.7, 57, 73)] },
    { inst: 'pad', stem: 0, gain: -1, pan: 0, send: 0.35, notes: pads(chords, 53, 71, 4, 0.55) },
    { inst: 'choir', stem: 2, gain: 3, pan: 0, send: 0.45, notes: pads(chords, 60, 77, 4, 0.65) }
  ];

  const bands: Array<() => Part[]> = [
    // Old Howler: stomp-and-clap string band at a gallop.
    () => [
      { inst: 'guitar', stem: 0, gain: -2, pan: -0.38, send: 0.12, notes: boomChuck(loop, bar(0), end, B, 0.7, 5) },
      { inst: 'fiddle', stem: 1, gain: 2, pan: 0.12, send: 0.22, bite: 0.85, tune: true, notes: [...introRise, ...a1, ...calls, ...a2] },
      { inst: 'fiddle', stem: 1, gain: -2, pan: 0.45, send: 0.25, bite: 0.7, notes: [...harmonise(a2, loop, scale, true, 0.85), ...harmonise(hymn, loop, scale, true, 0.7)] },
      { inst: 'mandolin', stem: 1, gain: 2, pan: -0.35, send: 0.2, tune: true, notes: [...hymn, ...shift(replies, 12)] },
      { inst: 'banjo', stem: 1, gain: 0, pan: 0.36, send: 0.12, notes: [...roll(loop, bar(0), bar(16), 0.25, ['forward', 'backward'], 0.62, (9 + key + 12) % 12), ...roll(loop, bar(24), end, 0.25, ['forward', 'foggy'], 0.66, (9 + key + 12) % 12)] },
      { inst: 'theremin', stem: 2, gain: -3, pan: -0.3, send: 0.6, bite: 0.5, notes: guideLine(loop, 77, 68, 82, 0.6, 16) },
      {
        inst: 'drums', stem: 0, gain: 0, pan: 0, send: 0.2,
        notes: [
          ...introDrums, ...crashes,
          ...tab({ kick: 'x.......x.x.....', stomp: 'x.......x.......', clap: '....x.......x...', brush: 'o.oox.ooo.oox.oo' }, bar(0), bar(7), 0.25, 0.92), ...fill(7),
          ...tab({ 'kick-heavy': 'x.....x.x.......', snare: '....x.......x...', brush: 'o.oox.ooo.oox.oo', tambourine: '..x...x...x...x.' }, bar(8), bar(15), 0.25, 0.92), ...fill(15),
          ...tab({ stomp: 'x...x...x...x...', clap: '....x.......x.x.' }, bar(16), bar(22), 0.25, 0.95),
          ...swell(tab({ snare: 'x.x.x.x.x.x.x.x.|xxxxxxxxxxxxxxxx', stomp: 'x...x...x...x...' }, bar(22), bar(24), 0.25, 0.9), bar(22), bar(24), 0.4, 1.05),
          ...tab({ 'kick-heavy': 'x...x...x...x...', stomp: 'x.......x.......', clap: '....x.......x...', brush: 'o.oox.ooo.oox.oo', tambourine: '..x...x...x...x.' }, bar(24), bar(31), 0.25, 0.95), ...fill(31)
        ]
      }
    ],
    // The Harvester: everything is a gear. Anvils, straight sixteenths, no swing, no mercy.
    () => [
      { inst: 'guitar', stem: 0, gain: -1, pan: -0.38, send: 0.1, notes: chops(loop, bar(0), end, B, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], 0.14, 0.62, 45, 60).map((n, i) => ({ ...n, v: n.v * (i % 12 < 3 ? 1.2 : 0.8) })) },
      { inst: 'lead', stem: 1, gain: 0.5, pan: 0.08, send: 0.2, tune: true, notes: [...introRise, ...a1, ...calls, ...a2] },
      { inst: 'fiddle', stem: 1, gain: 0, pan: 0.4, send: 0.22, bite: 1, tune: true, notes: [...hymn, ...shift(replies, 12)] },
      { inst: 'fiddle', stem: 1, gain: -3, pan: -0.42, send: 0.25, bite: 0.9, notes: [...harmonise(a2, loop, scale, true, 0.8), ...harmonise(hymn, loop, scale, true, 0.75)] },
      { inst: 'arp', stem: 2, gain: 1, pan: -0.3, send: 0.2, notes: arpeggio(loop, bar(0), end, 0.25, [0, 0, 2, 0, 3, 0, 1, 2], 0.6, 50, 67) },
      { inst: 'theremin', stem: 2, gain: -3, pan: 0.35, send: 0.5, bite: 0.8, notes: guideLine(loop, 76, 68, 82, 0.6, 16) },
      {
        inst: 'drums', stem: 0, gain: 0, pan: 0, send: 0.22,
        notes: [
          ...introDrums, ...crashes, ...tab({ anvil: '....x.......x...' }, 4, 12, 0.25, 0.8),
          ...tab({ 'kick-heavy': 'x...x...x...x...', 'snare-heavy': '....x.......x...', anvil: '..x..x....x..x..', hat: 'x.x.x.x.x.x.x.x.' }, bar(0), bar(7), 0.25, 0.92), ...fill(7),
          ...tab({ 'kick-heavy': 'x.....x...x.....', 'snare-heavy': '........x.......', anvil: 'x...x...x...x...', hat: 'xoxoxoxoxoxoxoxo' }, bar(8), bar(15), 0.25, 0.92), ...fill(15),
          ...tab({ stomp: 'x..x..x.x..x..x.', anvil: '....x.......x..x', 'tom-low': 'x...x...x...x...' }, bar(16), bar(22), 0.25, 0.9),
          ...swell(tab({ 'snare-heavy': 'x.x.x.x.x.x.x.x.|xxxxxxxxxxxxxxxx', anvil: 'x...x...x...x...' }, bar(22), bar(24), 0.25, 0.9), bar(22), bar(24), 0.4, 1.05),
          ...tab({ 'kick-heavy': 'x.x.x...x.x.x...', 'snare-heavy': '....x.......x...', anvil: '..x..x....x..x..', hat: 'x.x.x.x.x.x.x.x.' }, bar(24), bar(31), 0.25, 0.95), ...fill(31)
        ]
      }
    ],
    // The Heart: theremin carries the tune, arps orbit, and the banjo refuses to leave.
    () => [
      { inst: 'arp', stem: 0, gain: 0, pan: 0.32, send: 0.26, echo: 0.16, notes: cut(arpeggio(loop, bar(0), end, 0.25, [0, 1, 2, 3, 4, 3, 2, 1], 0.56, 52, 69), bar(16), bar(20)) },
      { inst: 'theremin', stem: 1, gain: 2, pan: 0.05, send: 0.42, echo: 0.14, bite: 0.7, tune: true, notes: [...introRise, ...a1, ...hymn, ...calls, ...a2] },
      { inst: 'lead', stem: 1, gain: -1, pan: -0.25, send: 0.24, notes: [...shift(a1, -12, 0.85), ...shift(hymn, -12, 0.9), ...shift(a2, -12, 0.95)] },
      { inst: 'banjo', stem: 1, gain: -2, pan: -0.4, send: 0.2, notes: roll(loop, bar(8), bar(16), 0.25, ['forward', 'foggy'], 0.6, 9) },
      { inst: 'banjo', stem: 1, gain: 2, pan: -0.3, send: 0.24, tune: true, notes: shift(replies, 0, 1.1) },
      { inst: 'fiddle', stem: 1, gain: -2, pan: 0.42, send: 0.34, bite: 0.8, notes: [...harmonise(hymn, loop, scale, true, 0.85), ...harmonise(a2, loop, scale, true, 0.8)] },
      { inst: 'arp', stem: 2, gain: -1, pan: -0.35, send: 0.3, open: 1.5, notes: arpeggio(loop, bar(0), end, 0.25, [5, 3, 4, 2, 3, 1, 2, 0], 0.55, 57, 74) },
      {
        inst: 'drums', stem: 0, gain: 0, pan: 0, send: 0.22,
        notes: [
          ...introDrums, ...crashes,
          ...tab({ 'kick-heavy': 'x...x...x...x...', 'snare-heavy': '....x.......x...', 'hat-open': '..x...x...x...x.', hat: 'xo.oxo.oxo.oxo.o' }, bar(0), bar(7), 0.25, 0.92), ...fill(7),
          ...tab({ 'kick-heavy': 'x...x...x...x.x.', 'snare-heavy': '....x.......x..o', 'hat-open': '..x...x...x...x.', ride: 'x...x...x...x...' }, bar(8), bar(15), 0.25, 0.94), ...fill(15),
          ...tab({ heartbeat: 'x.......x.......', 'tom-low': '......x.......xx', ride: 'x...x...x...x...' }, bar(16), bar(22), 0.25, 0.92),
          ...swell(tab({ 'snare-heavy': 'x.x.x.x.x.x.x.x.|xxxxxxxxxxxxxxxx', 'kick-heavy': 'x...x...x...x...' }, bar(22), bar(24), 0.25, 0.9), bar(22), bar(24), 0.4, 1.05),
          ...tab({ 'kick-heavy': 'x.x.x...x.x.x...', 'snare-heavy': '....x.......x..o', 'hat-open': '..x...x...x...x.', ride: 'x...x...x...x...' }, bar(24), bar(31), 0.25, 0.97), ...fill(31)
        ]
      }
    ]
  ];

  return {
    id: flavour.id, bpm: flavour.bpm, barBeats: B, pulse: 2, introBars: intro, loopBars: 32, tonic: (2 + key + 12) % 12, minor: true, swing: 0.5, gain: 0,
    stems: [{ name: 'engine', fade: null }, { name: 'lead', fade: [0.1, 0.35] }, { name: 'fury', fade: [0.55, 0.85] }],
    reverb: { t60: stage === 2 ? 2.4 : 1.6, damp: 4000 }, chords,
    parts: [...shared, ...bands[Math.max(0, Math.min(2, stage))]()]
  };
}
