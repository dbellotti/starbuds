import { SFX, type SfxName } from './catalog';
import { RECIPES } from './recipes';
import { room } from './voices';
import { db, deClick, normalise } from '../dsp/core';

/** Renders one variant, level-set and click-free. One channel, or two when the recipe asks for a room. */
export function renderSfx(name: SfxName, variant: number, sr: number): Float32Array[] {
  const made = RECIPES[name](sr, variant);
  const channels = made instanceof Float32Array ? [made] : room(made.dry, sr, made.wet, made.t60);
  // DC and rumble only cost headroom.
  let peak = 0;
  for (const channel of channels) {
    let slow = 0;
    const k = 1 - Math.exp(-2 * Math.PI * 22 / sr);
    for (let i = 0; i < channel.length; i++) {
      slow += k * (channel[i] - slow);
      channel[i] -= slow;
      peak = Math.max(peak, Math.abs(channel[i]));
    }
  }
  const target = db(SFX[name].level);
  const trimmed = channels.map((channel) => {
    if (channels.length === 1) normalise(channel, target);
    else for (let i = 0; i < channel.length; i++) channel[i] *= target / (peak || 1);
    return channel;
  });
  // Trim silence from the tail to save memory.
  let end = trimmed[0].length;
  const floor = target * 0.003;
  while (end > 64 && trimmed.every((c) => Math.abs(c[end - 1]) < floor)) end--;
  return trimmed.map((channel) => deClick(channel.slice(0, end), 8, Math.min(end >> 2, Math.floor(0.015 * sr))));
}
