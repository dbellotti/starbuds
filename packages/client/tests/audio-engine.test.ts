import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ClassId, GameEvent } from '@starbuds/shared';
import { midiToHz } from '../src/audio/dsp/core';
import { BANJO, GUITAR, MANDOLIN, UPRIGHT, pluck } from '../src/audio/dsp/strings';
import { EventMixer } from '../src/audio/events';
import { tracksToKeep } from '../src/audio/index';
import { decodeStem, encodeStem } from '../src/audio/music/codec';
import { framesOf } from '../src/audio/music/render';
import { compose } from '../src/audio/music/tracks';
import { layerGain } from '../src/audio/musicPlayer';
import { renderSfx } from '../src/audio/sfx/bank';
import { SFX, SFX_NAMES, type SfxName } from '../src/audio/sfx/catalog';

const SR = 32000;

test('strings are in tune', () => {
  for (const [spec, pitches] of [[BANJO, [50, 62, 74]], [GUITAR, [40, 55, 69]], [MANDOLIN, [57, 69, 81]], [UPRIGHT, [31, 40]]] as const) {
    for (const p of pitches) {
      const x = pluck(SR, p, 0.8, spec, 5);
      let best = -1;
      let cents = 0;
      for (let c = -40; c <= 40; c += 2) {
        const lag = SR / (midiToHz(p) * 2 ** (c / 1200));
        const k = Math.floor(lag);
        const f = lag - k;
        let sum = 0;
        let energy = 0;
        for (let i = 4000; i < 10000; i++) {
          const y = x[i + k] * (1 - f) + x[i + k + 1] * f;
          sum += x[i] * y;
          energy += y * y;
        }
        if (sum / Math.sqrt(energy) > best) {
          best = sum / Math.sqrt(energy);
          cents = c;
        }
      }
      assert.ok(Math.abs(cents) <= 4, `midi ${p} is ${cents} cents off`);
    }
  }
});

test('every sound renders clean at its catalogue level', () => {
  let bytes = 0;
  for (const name of SFX_NAMES) {
    for (let v = 0; v < SFX[name].variants; v++) {
      const channels = renderSfx(name, v, SR);
      let peak = 0;
      for (const channel of channels) {
        bytes += channel.length * 2;
        for (const x of channel) {
          assert.ok(Number.isFinite(x), name);
          peak = Math.max(peak, Math.abs(x));
        }
        assert.ok(Math.abs(channel[channel.length - 1]) < 0.002, `${name} ends in a click`);
      }
      const level = 20 * Math.log10(peak);
      assert.ok(Math.abs(level - SFX[name].level) < 1.5, `${name} peaks at ${level}`);
    }
  }
  assert.ok(bytes < 12e6, `${bytes} bytes of effects`);
});

test('memory stays under 70 MB in every scene', () => {
  const effects = 11e6 + 3e6;
  const track = (id: Parameters<typeof compose>[0]): { bytes: number; stems: number } => {
    const score = compose(id);
    return { bytes: framesOf(score, SR).total * score.stems.length * (3 + 4 / 64), stems: score.stems.length };
  };
  for (const [scene, stage] of [['title', 0], ['lobby', 0], ['farm', 0], ['boss', 0], ['wood', 1], ['boss', 1], ['crater', 2], ['boss', 2], ['victory', 0], ['defeat', 0]] as const) {
    const kept = tracksToKeep(scene, stage).map(track);
    // Up to 3.7 s of the playing track is decoded to float ahead of the playhead.
    const total = effects + kept.reduce((sum, t) => sum + t.bytes, 0) + kept[0].stems * 8 * SR * 3.7;
    assert.ok(total < 70e6, `${scene} ${stage}: ${(total / 1e6).toFixed(1)} MB`);
  }
});

test('stem codec keeps the side channel within 8 bits of its local peak', () => {
  const n = 1000;
  const left = Float32Array.from({ length: n }, (_, i) => 0.6 * Math.sin(i * 0.07));
  const right = Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin(i * 0.05 + 1));
  const l = new Float32Array(n - 100);
  const r = new Float32Array(n - 100);
  decodeStem(encodeStem(left, right, n), 100, n - 100, l, r);
  for (let i = 0; i < l.length; i++) {
    assert.ok(Math.abs(l[i] - left[i + 100]) < 0.003);
    assert.ok(Math.abs(r[i] - right[i + 100]) < 0.003);
  }
});

function listen(events: GameEvent[], minor = true): Array<{ name: SfxName; gain: number; pitch: number }> {
  const heard: Array<{ name: SfxName; gain: number; pitch: number }> = [];
  const classes: ClassId[] = ['hen', 'frog', 'bat', 'snake'];
  new EventMixer().handle(events, {
    localId: 1, x: 0, y: 0, minor, now: 10, classOf: (id) => classes[id - 1] ?? null, duck: () => undefined, bossPhase: () => undefined,
    play: (name, o) => { heard.push({ name, gain: o?.gain ?? 1, pitch: o?.pitch ?? 0 }); return true; }
  });
  return heard;
}

test('a massacre is summarised, not summed', () => {
  const kills = Array.from({ length: 40 }, (_, i): GameEvent => ({ type: 'kill', kind: 'crow', x: i, y: 0, elite: false, awakened: true, source: 1 }));
  const heard = listen(kills);
  assert.ok(heard.length <= 7, `${heard.length} sounds`);
  assert.equal(heard.filter((h) => h.name === 'kill-swarm').length, 1);
});

test('your sounds are louder than your friends\'', () => {
  const cast = (player: number): GameEvent => ({ type: 'cast', player, ability: 'secondary', combo: 0 });
  const [mine, theirs] = listen([cast(1), cast(2)]);
  assert.equal(mine.name, 'cast-hen-secondary');
  assert.equal(theirs.name, 'cast-frog-secondary');
  assert.ok(mine.gain > theirs.gain * 2);
});

test('chained pickups climb the pentatonic scale of the track', () => {
  const pick: GameEvent = { type: 'pickup', player: 1, kind: 'xp', x: 0, y: 0 };
  assert.deepEqual(listen([pick, pick, pick, pick, pick, pick]).map((h) => h.pitch), [0, 3, 5, 7, 10, 12]);
  assert.deepEqual(listen([pick, pick, pick], false).map((h) => h.pitch), [0, 2, 4]);
});

test('layers fade in over their window', () => {
  assert.equal(layerGain(null, 0), 1);
  assert.equal(layerGain([0.3, 0.6], 0.2), 0);
  assert.ok(Math.abs(layerGain([0.3, 0.6], 0.6) - 1) < 1e-9);
});
