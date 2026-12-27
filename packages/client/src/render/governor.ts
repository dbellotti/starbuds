import type { Settings } from '../contracts';

export type Tier = 'low' | 'medium' | 'high';
const TIERS: Tier[] = ['low', 'medium', 'high'];
const SCALES = [0.6, 0.72, 0.86, 1];

/** Picks a tier and a resolution scale from measured frame time. Steps down fast, creeps back up slowly. */
export class Governor {
  tier: Tier = 'medium';
  scale = 1;
  fps = 60;
  private auto = true;
  private average = 16;
  private slow = 0;
  private fast = 0;
  private step = SCALES.length - 1;
  /** Each failed climb makes the next attempt wait longer, so it settles instead of oscillating. */
  private patience = 6;
  private last = 0;

  configure(quality: Settings['quality']): void {
    this.auto = quality === 'auto';
    this.step = SCALES.length - 1;
    this.slow = this.fast = 0;
    this.tier = quality === 'auto' ? ((navigator.hardwareConcurrency || 4) >= 8 ? 'high' : 'medium') : quality;
    this.scale = 1;
  }

  /** Device pixels per CSS pixel to render at. */
  pixelRatio(): number {
    const cap = { low: 1, medium: 1.25, high: 2 }[this.tier];
    return Math.min(window.devicePixelRatio || 1, cap) * this.scale * (this.tier === 'low' ? 0.8 : 1);
  }

  /** Call once per frame. True when the tier or scale changed. */
  tick(now: number): boolean {
    const ms = now - this.last;
    this.last = now;
    // Tab switches and level loads say nothing about the GPU.
    if (ms <= 0 || ms > 250) return false;
    this.average += (ms - this.average) * 0.06;
    this.fps = 1000 / this.average;
    if (!this.auto) return false;
    this.slow = this.average > 19.5 ? this.slow + ms : 0;
    this.fast = this.average < 17.4 ? this.fast + ms : 0;
    if (this.slow > 1200) {
      this.slow = 0;
      this.patience *= 1.6;
      const tier = TIERS.indexOf(this.tier);
      if (this.step > 1 || (this.step > 0 && tier === 0)) this.step -= 1;
      else if (tier > 0) {
        this.tier = TIERS[tier - 1];
        this.step = SCALES.length - 1;
      } else return false;
    } else if (this.fast > this.patience * 1000 && this.step < SCALES.length - 1) {
      this.fast = 0;
      this.step += 1;
    } else return false;
    this.scale = SCALES[this.step];
    return true;
  }
}
