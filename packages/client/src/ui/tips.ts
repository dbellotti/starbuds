import type { PlayerSnap, Snapshot } from '@starbuds/shared';

import { withKeys } from './controls';
import { h } from './dom';

const STORE_KEY = 'starbuds.tips';
const SHOW_SECONDS = 5.5;
const GAP_SECONDS = 4;

/** What the tips know about the run so far. */
export interface TipState {
  s: Snapshot;
  me: PlayerSnap;
  /** Seconds in this run with the HUD up. */
  t: number;
  hurt: boolean;
  usedSecondary: boolean;
  picks: number;
  friendDown: boolean;
  /** Fights with mouse and keyboard, and without Auto attack. */
  aimsByHand: boolean;
}

interface Tip {
  id: string;
  text: string;
  /** Said instead on a touch screen. */
  touch?: string;
  when: (state: TipState) => boolean;
  /** Dismiss early once the player has clearly got it. */
  until?: (state: TipState) => boolean;
}

/** In priority order. Each is shown once, ever. */
const TIPS: Tip[] = [
  { id: 'revive', text: 'A friend is down. Stand next to them.', when: (x) => x.friendDown, until: (x) => !x.friendDown },
  { id: 'ult', text: 'Your head is full. {ultimate} empties it.',
    touch: 'Your head is full. Tap the glowing gem.', when: (x) => x.me.ult >= 1, until: (x) => x.me.ult < 1 },
  { id: 'dash', text: '{dash} dashes straight through attacks.', when: (x) => x.hurt },
  { id: 'rift', text: 'Everybody standing has to get in the rift.', when: (x) => x.s.stage.rift !== null, until: (x) => x.s.stage.rift === null },
  { id: 'boss', text: 'Coloured ground is about to hurt. Be elsewhere.', when: (x) => x.s.stage.phase === 'boss' },
  { id: 'move', text: '{move} to move, {aim} to aim, hold {primary} to attack.',
    touch: 'Drag on the left to move. You attack by yourself.', when: (x) => x.t > 2.5 },
  { id: 'shard', text: 'Follow an arrow to a shard and stand near it.', when: (x) => x.t > 9 && x.s.stage.phase === 'hunt', until: (x) => x.s.stage.shards.some((shard) => shard.active) },
  { id: 'surge', text: 'Hold the ring. Enemies inside slow it down.', when: (x) => x.s.stage.shards.some((shard) => shard.active) },
  { id: 'secondary', text: '{secondary} does the clever thing.',
    touch: 'Tap {secondary}, or drag it to aim.', when: (x) => x.t > 24 && !x.usedSecondary, until: (x) => x.usedSecondary },
  { id: 'build', text: '{build} shows what you have become.', when: (x) => x.picks > 1 },
  { id: 'auto', text: 'Rather not aim? {pause}, Settings, Auto attack.', when: (x) => x.aimsByHand && x.t > 45 }
];

function readSeen(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export class Tips {
  readonly el = h('div', 'tip');
  private readonly seen = readSeen();
  private current: Tip | null = null;
  private left = 0;

  constructor() {
    this.el.hidden = true;
  }

  update(state: TipState, dt: number): void {
    this.left -= dt;
    if (this.current) {
      if (this.left <= 0 || (this.left < SHOW_SECONDS - 1.5 && this.current.until?.(state))) {
        this.current = null;
        this.left = GAP_SECONDS;
        this.el.hidden = true;
      }
      return;
    }
    if (this.left > 0 || this.seen.size >= TIPS.length) return;
    for (const tip of TIPS) {
      if (this.seen.has(tip.id) || !tip.when(state)) continue;
      this.show(tip);
      return;
    }
  }

  hide(): void {
    this.current = null;
    this.left = 0;
    this.el.hidden = true;
  }

  private show(tip: Tip): void {
    this.current = tip;
    this.left = SHOW_SECONDS;
    this.seen.add(tip.id);
    this.el.replaceChildren(...(tip.touch
      ? [h('span', 'not-touch', ...withKeys(tip.text)), h('span', 'on-touch', ...withKeys(tip.touch))]
      : withKeys(tip.text)));
    this.el.hidden = false;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify([...this.seen]));
    } catch {
      // They will see it again next time. They may need it.
    }
  }
}
