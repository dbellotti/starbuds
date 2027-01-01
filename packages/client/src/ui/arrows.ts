import { MIN_VIEW_WIDTH, VIEW_HEIGHT } from '@starbuds/shared';
import type { ClassId, Snapshot } from '@starbuds/shared';

import { bind, bindClass, bindShow, gem, h, pointer } from './dom';

/** Screen margins the arrows keep to, as fractions of the 80x45 rem reference frame. */
const INSET_X = 3;
const INSET_TOP = 6.5;
const INSET_BOTTOM = 11.5;
/** CSS pixels kept clear for the thumb buttons, bottom right; see .pad in css/touch.css. */
const PAD_W = 205;
const PAD_H = 190;
const KINDS = ['shard', 'shard', 'shard', 'boss', 'rift', 'friend', 'friend', 'friend'] as const;

type Eye = { id: number; x: number; y: number };

interface Arrow {
  show: (on: boolean) => void;
  place: (value: string) => void;
  turn: (value: string) => void;
  gem: (value: ClassId) => void;
  near: (on: boolean) => void;
}

/** Points at things that matter and are off screen. Assumes the camera keeps the local player near the centre. */
export class Arrows {
  readonly el = h('div', 'arrows');
  private readonly arrows: Arrow[];
  private halfW = 640;
  private halfH = 360;
  private rem = 16;
  private nearest = -1;
  private view = VIEW_HEIGHT;
  /** Buttons in the corner: arrows go over the top of them. */
  pad = false;

  constructor() {
    this.arrows = KINDS.map((kind) => {
      const tip = h('span', 'arrow-turn', pointer());
      const el = h('div', `arrow arrow-${kind}`, tip, gem());
      this.el.append(el);
      const show = bindShow(el);
      show(false);
      return {
        show,
        place: bind((v: string) => (el.style.transform = v)),
        turn: bind((v: string) => (tip.style.transform = v)),
        gem: bind((v: ClassId) => (el.dataset.gem = v)),
        near: bindClass(el, 'is-near')
      };
    });
  }

  get aspect(): number {
    return this.halfW / this.halfH;
  }

  resize(rem: number, width: number, height: number): void {
    this.halfW = width / 2;
    this.halfH = height / 2;
    this.rem = rem;
  }

  /** `me` is the middle of the picture, `view` its height in world units before a tall screen adds to it. */
  update(s: Snapshot, me: Eye, classOf: (id: number) => ClassId, view = VIEW_HEIGHT): void {
    this.view = Math.max(view, MIN_VIEW_WIDTH / this.aspect);
    const hunting = s.stage.phase === 'hunt' || s.stage.phase === 'boss';
    // Three equal arrows are three questions. The nearest shard is the answer.
    let nearest = -1;
    let best = Infinity;
    for (let i = 0; i < 3; i += 1) {
      const shard = s.stage.shards[i];
      const d = shard && !shard.done ? Math.hypot(shard.x - me.x, shard.y - me.y) - (i === this.nearest ? 150 : 0) : Infinity;
      if (d >= best) continue;
      best = d;
      nearest = i;
    }
    this.nearest = nearest;
    for (let i = 0; i < 3; i += 1) {
      this.arrows[i].near(i === nearest);
      const shard = s.stage.shards[i];
      if (shard && hunting && !shard.done && s.stage.phase === 'hunt') this.point(i, me, shard.x, shard.y);
      else this.arrows[i].show(false);
    }

    let bossSeen = false;
    if (s.stage.phase === 'boss') {
      for (const e of s.enemies) {
        if (e.id !== s.stage.bossId) continue;
        this.point(3, me, e.x, e.y);
        bossSeen = true;
        break;
      }
    }
    if (!bossSeen) this.arrows[3].show(false);

    if (s.stage.rift) this.point(4, me, s.stage.rift.x, s.stage.rift.y);
    else this.arrows[4].show(false);

    let slot = 5;
    for (const p of s.players) {
      if (p.id === me.id || p.status !== 'downed' || slot >= KINDS.length) continue;
      this.arrows[slot].gem(classOf(p.id));
      this.point(slot, me, p.x, p.y);
      slot += 1;
    }
    for (; slot < KINDS.length; slot += 1) this.arrows[slot].show(false);
  }

  private point(index: number, me: Eye, x: number, y: number): void {
    const arrow = this.arrows[index];
    const scale = (this.halfH * 2) / this.view;
    const dx = (x - me.x) * scale;
    const dy = (y - me.y) * scale;
    if (Math.abs(dx) < this.halfW * 0.92 && Math.abs(dy) < this.halfH * 0.88) {
      arrow.show(false);
      return;
    }
    const maxX = this.halfW - INSET_X * this.rem;
    // On a phone the margins would meet in the middle, on top of the hero.
    const maxY = this.halfH - Math.min((dy < 0 ? INSET_TOP : INSET_BOTTOM) * this.rem, this.halfH * 0.42);
    const t = Math.min(maxX / Math.max(1, Math.abs(dx)), maxY / Math.max(1, Math.abs(dy)));
    arrow.show(true);
    const left = this.halfW + dx * t;
    let top = this.halfH + dy * t;
    if (this.pad && left > this.halfW * 2 - PAD_W) top = Math.min(top, this.halfH * 2 - PAD_H);
    arrow.place(`translate(${Math.round(left)}px,${Math.round(top)}px)`);
    arrow.turn(`rotate(${Math.round((Math.atan2(dy, dx) * 180) / Math.PI / 2) * 2}deg)`);
  }
}
