import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loudness } from '../src/audio/dsp/effects';
import { TrackRenderer, framesOf } from '../src/audio/music/render';
import { chordAt, type Score } from '../src/audio/music/score';
import { TRACK_IDS, compose } from '../src/audio/music/tracks';

const SR = 32000;
const scores = new Map(TRACK_IDS.map((id) => [id, compose(id)]));
const endOf = (s: Score): number => (s.introBars + s.loopBars) * s.barBeats;
const semitone = (a: number, b: number): boolean => [1, 11].includes(Math.abs(a - b) % 12);

function render(score: Score): { channels: Float32Array[]; renderer: TrackRenderer } {
  const renderer = new TrackRenderer(score, SR);
  const channels = Array.from({ length: score.stems.length * 2 }, () => new Float32Array(renderer.frames.total));
  let at = 0;
  while (!renderer.done) {
    const block = renderer.renderFloat();
    block.channels.forEach((c, k) => channels[k].set(c.subarray(0, block.n), at));
    at += block.n;
  }
  return { channels, renderer };
}

test('every chart fills its form and stage tracks loop for 60-90 s', () => {
  for (const [id, s] of scores) {
    const last = s.chords[s.chords.length - 1];
    assert.equal(last.t + last.d, endOf(s), `${id} chart length`);
    for (const part of s.parts) for (const n of part.notes) assert.ok(n.t >= 0 && n.t < endOf(s), `${id} ${part.inst} note outside the form`);
    if (['title', 'lobby', 'farm', 'wood', 'crater'].includes(id)) {
      const seconds = s.loopBars * s.barBeats * 60 / s.bpm;
      assert.ok(seconds > 60 && seconds < 90, `${id} loops after ${seconds}`);
    }
  }
});

test('no accidental semitone clashes on strong beats', () => {
  for (const [id, s] of scores) {
    const notes = s.parts.flatMap((p) => (p.inst === 'drums' ? [] : p.notes.map((n) => ({ ...n, inst: p.inst }))));
    for (let t = 0; t < endOf(s); t += s.pulse) {
      const chord = chordAt(s.chords, t);
      const pcs = [...chord.tones, chord.bass];
      const sounding = notes.filter((n) => n.t <= t + 0.05 && n.t + n.d > t + 0.12);
      for (const a of sounding) {
        for (const b of sounding) {
          // Phrygian pedal chords contain their own semitone, on purpose.
          if (!semitone(a.p, b.p) || (pcs.includes(a.p % 12) && pcs.includes(b.p % 12))) continue;
          assert.fail(`${id} bar ${Math.floor(t / s.barBeats) - s.introBars + 1} beat ${t % s.barBeats + 1}: ${a.inst} ${a.p} against ${b.inst} ${b.p} over ${chord.name}`);
        }
      }
    }
  }
});

test('the call (1 5 5 6 5) is quoted by every track and tunes end on the tonic chord', () => {
  for (const [id, s] of scores) {
    const quoted = s.parts.some((part) => {
      const p = part.notes.map((n) => n.p);
      return p.some((root, i) => root % 12 === s.tonic && (p[i + 1] - root) === 7
        && p.slice(i + 2, i + 7).some((x) => [8, 9].includes(x - root)));
    });
    assert.ok(quoted, `${id} never quotes the call`);
  }
  for (const id of ['victory', 'defeat', 'lobby', 'farm'] as const) {
    const s = scores.get(id) as Score;
    const final = s.chords[s.chords.length - 1].chord;
    assert.equal(final.root, s.tonic, id);
  }
});

test('masters: loudness, true peak, DC, stereo, seam and silence', () => {
  for (const [id, s] of scores) {
    const { channels, renderer } = render(s);
    const { intro, loop, overlap, total } = renderer.frames;
    const left = new Float32Array(total);
    const right = new Float32Array(total);
    for (let c = 0; c < channels.length; c++) for (let i = 0; i < total; i++) (c % 2 ? right : left)[i] += channels[c][i];
    const lufs = loudness(left, right, SR);
    assert.ok(lufs > -20.5 && lufs < -14.5, `${id} ${lufs} LUFS`);
    let peak = 0;
    let dc = 0;
    let lr = 0;
    let ll = 0;
    let rr = 0;
    for (let i = 2; i < total - 2; i++) {
      // Cubic midpoint catches inter-sample peaks.
      const mid = (9 * (left[i] + left[i + 1]) - left[i - 1] - left[i + 2]) / 16;
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]), Math.abs(mid));
      dc += left[i];
      lr += left[i] * right[i];
      ll += left[i] ** 2;
      rr += right[i] ** 2;
    }
    assert.ok(peak < 0.89, `${id} peaks at ${peak}`);
    assert.ok(Math.abs(dc / total) < 0.002, `${id} DC`);
    const correlation = lr / Math.sqrt(ll * rr);
    assert.ok(correlation > 0.3 && correlation < 0.95, `${id} stereo correlation ${correlation}`);
    if (loop) {
      let gap = 0;
      for (let i = -200; i < 0; i++) gap = Math.max(gap, Math.abs(left[intro + loop + overlap + i] - left[intro + overlap + i]));
      assert.ok(gap < 0.002, `${id} seam differs by ${gap}`);
    }
    let quiet = 0;
    for (let at = 0; at < total - SR / 10; at += SR / 10) {
      let power = 0;
      for (let i = at; i < at + SR / 10; i++) power += left[i] ** 2;
      quiet = power / (SR / 10) < 1e-5 ? quiet + 0.1 : 0;
      assert.ok(quiet < 0.6 || at > total - 3 * SR, `${id} falls silent at ${at / SR}s`);
    }
  }
});

test('frames are whole loops', () => {
  const frames = framesOf({ bpm: 120, barBeats: 4, introBars: 2, loopBars: 8 }, SR);
  assert.deepEqual([frames.intro, frames.loop], [4 * SR, 16 * SR]);
});
