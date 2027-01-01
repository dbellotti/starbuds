/**
 * The Stardust Stampede theme. Its head, "the call", is a rising fifth that reaches one step further and falls back:
 *
 *     1 . 5 5 | 6 . 5 4
 *
 * On the farm the sixth is natural and hopeful (Dorian). Nearer the meteor it flattens. Every track quotes it.
 */

/** Title, D Dorian. Bass falls F E D C Bb A under the rising bridge. */
export const TITLE_CHORDS = {
  a1: 'Dm G/B Dm/F C Dm G Bb Asus4,A',
  a2: 'Dm G/B Dm/F C Bb C Dm Dm,C',
  b: 'F C/E G/D Dm/C Bb F/A Gm A',
  a3: 'Dm G/B Dm/F C Bb C Dm Dm,Am'
};
export const TITLE_TUNE = {
  a1: `D4q. A4e A4h | B4q. A4e G4h | F4q. G4e A4q D4q | E4h. C4q |
       D4q. A4e A4q C5q | D5q. B4e G4h | F4q Bb4q D5q. C5e | D5h C#5h`,
  a2: `D4q. A4e A4h | B4q. A4e G4h | F4q. G4e A4q D4q | E4h. C4q |
       D5q. C5e Bb4q F4q | G4q. F4e E4q C4q | D4w | -w`,
  b: `F4e G4e A4q C5h | E4e F4e G4q C5h | D4e G4e B4q D5h | D5q. C5e A4h |
      D5e E5e F5q D5h | C5q. A4e F4h | Bb4q. A4e G4q Bb4q | A4h C#5h`
};

/** Combat reprise, D minor. Same call, clenched. */
export const BOSS_CHORDS = {
  a: 'Dm Dm Bb A Dm Dm Eb A',
  b: 'Dm G F C Bb Gm A A',
  c: 'Dm Dm Eb/D Eb/D Dm Dm Bb A'
};
export const BOSS_TUNE = {
  a: `D5e D5e A5e Bb5e A5q F5q | D5e D5e A5q F5e G5e E5q | D5e D5e F5q Bb5e A5e F5q | E5e E5e A5q G5e E5e C#5q |
      D5e D5e A5e Bb5e A5q F5q | D5e E5e F5e G5e A5h | Bb5q. G5e Eb5h | A5q G5q E5q C#5q`,
  b: `D5q. A5e A5h | B5q. A5e G5h | A5q. G5e F5q C5q | G5q. F5e E5h |
      F5q. E5e D5q Bb4q | D5q. Bb4e G4q Bb4q | A4q C#5q E5q G5q | A5h. -q`,
  c: `A5e F5e D5e A4e D5h | D4e F4e A4e D5e A4h | Bb5e G5e Eb5e Bb4e Eb5h | Eb4e G4e Bb4e Eb5e Bb4h |
      A5e F5e D5e A4e D5h | D4e F4e A4e D5e A4h | D5q F5q Bb5h | A5q G5q E5q C#5q`
};
