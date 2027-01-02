import { SHARD_RADIUS, type FxKind, type GameEvent } from '@starbuds/shared';

import { Calm, overHero } from './calm';
import { Shape } from './decals';
import { GOLD, HEAL, HOSTILE, METEOR, METEOR_TINTS, WARM, rgb, type Rgb } from './palette';
import { Mote, type Numbers } from './particles';
import { lightning, rand, share, veil, type Brush } from './stage';

const WHITE: Rgb = [1, 1, 1];
const ICE = rgb(METEOR);
const EMBER = rgb(0xff8a3d);
const DIRT = rgb(0x7a6250);
const SHELL = rgb(0xffeccb);
const HURT = rgb(0xff5a5a);

type Style =
  | FxKind | 'puff' | 'ring' | 'pillar' | 'ping' | 'star' | 'heal';

interface Live {
  style: Style;
  x: number;
  y: number;
  x2: number;
  y2: number;
  r: number;
  c: Rgb;
  t: number;
  life: number;
  seed: number;
  /** Relative line weight for 'ring'. */
  weight: number;
  /** Less than 1 for what a friend did; see `modest`. */
  share: number;
}

const LIVE = 112;
/** A late build can throw hundreds of events in one tick. Beyond these nobody could tell anyway. */
const FX_PER_FRAME = 32;
const FX_PER_KIND = 8;
const HITS_PER_FRAME = 64;
const NUMBERS_PER_SECOND = 40;
const NUMBER_BURST = 12;
/** One body shows its running total this often, however many times it is hit. */
const TALLY_SECONDS = 0.28;
const SPARKS_PER_FRAME = 130;

/** Radius up to which an enemy effect counts as an ordinary enemy's. Bosses hit wider. */
const SMALL_HIT = 78;
const LIFE: Partial<Record<Style, number>> = {
  arc: 0.17, thunder: 0.26, 'meteor-impact': 0.75, slam: 0.6, spear: 0.16, claw: 0.24, dive: 0.4, 'clone-strike': 0.24,
  shockwave: 0.4, nova: 0.5, explosion: 0.42, howl: 0.8, blink: 0.35, collapse: 0.5, summon: 0.7, 'boulder-impact': 0.45,
  'stone-ring': 0.4, 'ward-break': 0.4, taunt: 0.55, reflect: 0.22, 'egg-burst': 0.4, feathers: 0.3, 'bolt-hit': 0.16,
  pillar: 0.8, ping: 3, star: 0.5, heal: 0.6, puff: 0.35, ring: 0.4
};

interface Hit {
  target: number;
  x: number;
  y: number;
  amount: number;
  crit: boolean;
  mine: boolean;
  source: number;
}

/** Damage dealt to one body and not yet shown. */
interface Tally {
  x: number;
  y: number;
  amount: number;
  crit: boolean;
  mine: boolean;
  source: number;
  wait: number;
}

export interface Kick {
  trauma(amount: number): void;
  punch(amount: number): void;
}

/** One-shot visuals: turns events into short-lived shapes, particles, numbers and camera kicks. */
export class Effects {
  showNumbers = true;
  /** Off on small screens, where only your own numbers fit. */
  friendNumbers = true;
  private readonly live: Live[] = Array.from({ length: LIVE }, () => ({
    style: 'ring', x: 0, y: 0, x2: 0, y2: 0, r: 0, c: WHITE, t: 1, life: 0, seed: 0, weight: 1, share: 1
  }));
  private head = 0;
  private readonly hits: Hit[] = Array.from({ length: HITS_PER_FRAME }, () => ({
    target: 0, x: 0, y: 0, amount: 0, crit: false, mine: false, source: 0
  }));
  private readonly tallies = new Map<number, Tally>();
  private readonly perKind = new Map<FxKind, number>();
  /** Life steal arrives in crumbs; show it as a sum. */
  private healed = 0;
  private healWait = 0;
  private localId = 0;
  private numberBudget = NUMBER_BURST;
  private sparkBudget = SPARKS_PER_FRAME;
  private readonly calm = new Calm();

  constructor(
    private readonly b: Brush,
    private readonly numbers: Numbers,
    private readonly kick: Kick,
    private readonly colorOf: (owner: number) => Rgb,
    private readonly whereIs: (player: number) => { x: number; y: number } | null
  ) {}

  clear(): void {
    for (const f of this.live) f.life = 0;
    this.tallies.clear();
    this.calm.reset();
    this.b.calm = 1;
  }

  /** The others at this computer get the same numbers and jolts as the first player. */
  guestIds: readonly number[] = [];

  handle(events: GameEvent[], localId: number): void {
    this.localId = localId;
    this.sparkBudget = SPARKS_PER_FRAME;
    this.perKind.clear();
    this.mergeHits(events);
    // Local and hostile effects claim the budget first; allies fill what is left.
    let budget = FX_PER_FRAME;
    for (let pass = 0; pass < 2; pass += 1) {
      for (const e of events) {
        if (e.type !== 'fx' || (pass === 0) !== (e.owner === 0 || this.b.own.includes(e.owner)) || budget <= 0) continue;
        const used = this.perKind.get(e.fx) ?? 0;
        if (used >= FX_PER_KIND) continue;
        this.perKind.set(e.fx, used + 1);
        budget -= 1;
        this.fx(e.fx, e.x, e.y, e.x2, e.y2, e.radius, e.owner ? this.colorOf(e.owner) : HOSTILE, e.owner ? share(this.b, e.owner) : 1);
      }
    }
    for (const e of events) this.other(e, localId);
  }

  private mergeHits(events: GameEvent[]): void {
    let n = 0;
    for (const e of events) {
      if (e.type !== 'hit') continue;
      let h: Hit | null = null;
      for (let i = 0; i < n; i += 1) if (this.hits[i].target === e.target) h = this.hits[i];
      if (!h) {
        if (n === HITS_PER_FRAME) continue;
        h = this.hits[n];
        n += 1;
        h.target = e.target;
        h.amount = 0;
        h.crit = false;
        h.mine = false;
      }
      h.x = e.x;
      h.y = e.y;
      h.amount += e.amount;
      h.crit ||= e.crit;
      h.mine ||= this.b.own.includes(e.source);
      if (e.source) h.source = e.source;
    }
    let punched = false;
    for (let pass = 0; pass < 3; pass += 1) {
      for (let i = 0; i < n; i += 1) {
        const h = this.hits[i];
        if (pass !== (h.mine ? (h.crit ? 0 : 1) : 2)) continue;
        const c = this.colorOf(h.source);
        this.burst(Mote.spark, h.x, 14, h.y, (h.crit ? 7 : 3) * this.b.calm * (h.mine ? 1 : this.b.modest), h.crit ? 170 : 110, c, h.crit ? 3 : 2.2, 0.28);
        if (h.crit && h.mine && !punched) {
          this.kick.punch(0.012 * this.b.calm);
          punched = true;
        }
        if (this.showNumbers && (h.mine || this.friendNumbers)) this.tally(h);
      }
    }
  }

  private tally(h: Hit): void {
    let t = this.tallies.get(h.target);
    if (!t) this.tallies.set(h.target, (t = { x: 0, y: 0, amount: 0, crit: false, mine: false, source: 0, wait: 0 }));
    t.x = h.x;
    t.y = h.y;
    t.amount += h.amount;
    t.crit ||= h.crit;
    t.mine ||= h.mine;
    t.source = h.source;
  }

  /** What cannot be shown yet keeps adding up, so the totals stay honest. */
  private showTallies(dt: number): void {
    for (const [target, t] of this.tallies) {
      t.wait -= dt;
      if (t.wait > 0) continue;
      if (t.amount < 1) {
        this.tallies.delete(target);
        continue;
      }
      // A friend's numbers give way to yours.
      if (this.numberBudget < (t.mine ? 1 : NUMBER_BURST / 2)) continue;
      this.numberBudget -= 1;
      const size = (t.crit ? 11.5 : 8.5) + Math.min(4, Math.log2(1 + t.amount / 25) * 0.9);
      this.numbers.pop(
        t.x + rand(-13, 13), 28 + rand(0, 14), t.y, Math.round(t.amount), t.crit ? GOLD : t.mine ? WHITE : this.colorOf(t.source),
        t.mine ? size : size * 0.75, t.crit ? 0.85 : 0.6
      );
      t.amount = 0;
      t.crit = t.mine = false;
      t.wait = TALLY_SECONDS / this.b.calm;
    }
  }

  private spawn(style: Style, x: number, y: number, r: number, c: Rgb, x2 = x, y2 = y, life = 0, weight = 1): Live {
    const f = this.live[this.head];
    this.head = (this.head + 1) % LIVE;
    f.style = style;
    f.x = x;
    f.y = y;
    f.x2 = x2;
    f.y2 = y2;
    f.r = r;
    f.c = c;
    f.t = 0;
    f.life = life || LIFE[style] || 0.4;
    f.seed = Math.floor(Math.random() * 97);
    f.weight = weight;
    f.share = 1;
    return f;
  }

  private burst(mode: number, x: number, y: number, z: number, count: number, speed: number, c: Rgb, size: number, life: number, gravity = 0, up = 0.6, glow = true): void {
    const n = Math.min(this.sparkBudget, Math.ceil(count * this.b.density * this.b.spray));
    this.sparkBudget -= n;
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * 6.2832;
      const v = speed * rand(0.35, 1);
      this.b.particles.emit(mode, x, y, z, Math.cos(a) * v, v * rand(-0.1, up), Math.sin(a) * v, c, size * rand(0.7, 1.3), life * rand(0.7, 1.3), gravity, 3.5, glow);
    }
  }

  private fx(kind: FxKind, x: number, y: number, x2: number, y2: number, radius: number, c: Rgb, part: number): void {
    const { kick } = this;
    // A build that hits twenty times a second must not shake the screen twenty times as hard.
    // The warning has already said it: an ordinary enemy's hit lands with one soft ring, a boss's with everything.
    const soft = c === HOSTILE && radius <= SMALL_HIT;
    const shake = soft ? 0.4 : c === HOSTILE ? 1 : (part === 1 ? 1 : 0.4) * this.b.calm;
    const r = radius || 30;
    this.spawn(kind, x, y, r, c, x2, y2, 0, soft ? 0.6 : 1).share = part;
    this.b.spray = soft ? 0.4 : part;
    switch (kind) {
      case 'bolt-hit':
        this.burst(Mote.spark, x, 14, y, 5, 120, c, 2.2, 0.3);
        break;
      case 'arc':
        this.burst(Mote.spark, x2, 14, y2, 4, 110, c, 2, 0.25);
        break;
      case 'thunder':
        this.burst(Mote.spark, x, 8, y, 14, 210, c, 3, 0.4);
        kick.trauma(0.12 * shake);
        break;
      case 'egg-burst':
        this.burst(Mote.chip, x, 14, y, 12, 220, SHELL, 4, 0.6, 420, 1.4, false);
        this.burst(Mote.spark, x, 14, y, 18, 230, c, 3, 0.45);
        kick.trauma(0.22 * shake);
        break;
      case 'meteor-impact':
        this.burst(Mote.chip, x, 6, y, 14, 240, DIRT, 4.5, 0.8, 520, 1.6, false);
        this.burst(Mote.spark, x, 10, y, 18, 260, c, 3.4, 0.5);
        kick.trauma(0.26 * shake);
        break;
      case 'slam':
      case 'boulder-impact':
        this.burst(Mote.chip, x, 5, y, 12, 180, DIRT, 4, 0.7, 520, 1.6, false);
        this.burst(Mote.spark, x, 8, y, 10, 190, c, 2.6, 0.4);
        kick.trauma((kind === 'slam' ? 0.24 : 0.16) * shake);
        break;
      case 'stone-ring':
        this.burst(Mote.chip, x, 5, y, 18, 200, DIRT, 5, 0.7, 480, 1.4, false);
        break;
      case 'explosion':
        this.burst(Mote.spark, x, 14, y, 22, 270, c, 3.6, 0.5);
        this.burst(Mote.chip, x, 14, y, 8, 200, WARM, 4, 0.6, 380, 1.4);
        kick.trauma(0.25 * shake);
        break;
      case 'nova':
      case 'collapse':
        this.burst(Mote.spark, x, 14, y, 30, 330, c, 3.6, 0.55);
        kick.trauma((kind === 'collapse' ? 0.45 : 0.2) * shake);
        break;
      case 'shockwave':
        this.burst(Mote.chip, x, 4, y, 8, 170, DIRT, 3.4, 0.6, 480, 1.4, false);
        kick.trauma(0.1 * shake);
        break;
      case 'dive':
      case 'clone-strike':
      case 'claw':
        this.burst(Mote.spark, x2, 16, y2, 9, 190, c, 2.8, 0.35);
        break;
      case 'spear':
        this.burst(Mote.spark, x2, 14, y2, 4, 130, c, 2.4, 0.25);
        break;
      case 'feathers':
        this.burst(Mote.chip, x, 18, y, 16, 170, c, 4, 0.9, 90, 1.2);
        break;
      case 'summon':
      case 'blink':
        this.burst(Mote.spark, x, 14, y, 14, 90, c, 3, 0.55, -90, 1.6);
        break;
      case 'howl':
        kick.trauma(0.35);
        break;
      case 'ward-break':
        this.burst(Mote.chip, x, 18, y, 12, 190, ICE, 4, 0.55, 380, 1.3);
        break;
      case 'reflect':
        this.burst(Mote.spark, x, 14, y, 6, 160, c, 2.4, 0.3);
        break;
      case 'taunt':
        break;
    }
    this.b.spray = 1;
  }

  private other(e: GameEvent, localId: number): void {
    const { kick } = this;
    switch (e.type) {
      case 'hurt': {
        const mine = e.player === localId || this.guestIds.includes(e.player);
        const at = this.whereIs(e.player) ?? e;
        this.burst(Mote.chip, at.x, 16, at.y, mine ? 9 : 4, 150, HURT, 3.4, 0.5, 340, 1.3);
        if (!mine) return;
        kick.trauma(Math.min(0.55, 0.26 + e.amount / 90));
        this.spawn('ring', at.x, at.y, 34, HURT, at.x, at.y, 0.28);
        if (this.showNumbers) this.numbers.pop(at.x, 58, at.y, Math.max(1, Math.round(e.amount)), HURT, 14, 0.9, '-');
        return;
      }
      case 'heal': {
        const at = this.whereIs(e.player);
        if (!at || e.amount < 1) return;
        this.burst(Mote.spark, at.x, 8, at.y, 6, 40, HEAL, 2.8, 0.8, -60, 1.4);
        if (e.player === localId) this.healed += e.amount;
        return;
      }
      case 'kill': {
        const c = e.awakened || e.elite ? HOSTILE : WARM;
        this.burst(Mote.spark, e.x, 12, e.y, e.elite ? 24 : 7, e.elite ? 260 : 150, c, e.elite ? 3.6 : 2.4, 0.45);
        this.spawn('puff', e.x, e.y, e.elite ? 26 : 13, c);
        if (e.elite) {
          this.spawn('ring', e.x, e.y, 90, c);
          kick.trauma(0.25);
        }
        return;
      }
      case 'pickup':
        if (e.kind === 'chest') {
          this.spawn('pillar', e.x, e.y, 26, GOLD);
          this.burst(Mote.chip, e.x, 12, e.y, 24, 190, GOLD, 3.6, 0.9, 330, 1.7);
        } else if (e.kind === 'berry') this.burst(Mote.spark, e.x, 12, e.y, 8, 70, HEAL, 2.6, 0.5, -60, 1.3);
        else this.burst(Mote.spark, e.x, 14, e.y, e.kind === 'xp' ? 2 : 6, 60, e.kind === 'stardust' ? GOLD : ICE, 2, 0.3, 0, 1.3);
        return;
      case 'level-up': {
        const at = this.whereIs(e.player);
        if (!at) return;
        const c = this.colorOf(e.player);
        this.spawn('pillar', at.x, at.y, 30, c, at.x, at.y, 0.9);
        this.spawn('ring', at.x, at.y, 120, c, at.x, at.y, 0.6, 1.6);
        this.spawn('ring', at.x, at.y, 70, GOLD, at.x, at.y, 0.75);
        this.burst(Mote.spark, at.x, 10, at.y, 26, 130, GOLD, 3.4, 0.9, -110, 1.8);
        if (e.player === localId) kick.punch(0.035);
        return;
      }
      case 'card-taken':
      case 'revived': {
        const at = this.whereIs(e.player);
        if (!at) return;
        const c = e.type === 'revived' ? HEAL : this.colorOf(e.player);
        this.spawn('ring', at.x, at.y, 80, c, at.x, at.y, 0.5);
        this.burst(Mote.spark, at.x, 10, at.y, 16, 110, c, 3, 0.7, -90, 1.6);
        return;
      }
      case 'downed':
      case 'died': {
        const at = this.whereIs(e.player);
        if (!at) return;
        this.spawn('ring', at.x, at.y, 110, HURT, at.x, at.y, 0.7, 1.5);
        this.burst(Mote.chip, at.x, 16, at.y, 22, 210, this.colorOf(e.player), 4, 0.9, 380, 1.5);
        kick.trauma(e.player === localId ? 0.7 : 0.35);
        return;
      }
      case 'boss-spawn':
        kick.trauma(0.8);
        return;
      case 'boss-phase':
        kick.trauma(0.6);
        kick.punch(0.05);
        return;
      case 'boss-dead':
        for (let i = 0; i < 4; i += 1) this.spawn('ring', e.x, e.y, 120 + i * 95, i % 2 ? WHITE : HOSTILE, e.x, e.y, 0.6 + i * 0.22, 2.4);
        this.spawn('pillar', e.x, e.y, 60, HOSTILE, e.x, e.y, 1.6);
        for (const c of METEOR_TINTS) this.burst(Mote.chip, e.x, 30, e.y, 18, 340, c, 6, 1.3, 330, 1.6);
        kick.trauma(1);
        kick.punch(0.08);
        return;
      case 'rift-open':
        this.spawn('ring', e.x, e.y, 200, ICE, e.x, e.y, 0.8, 2);
        this.spawn('pillar', e.x, e.y, 44, ICE, e.x, e.y, 1.2);
        kick.trauma(0.4);
        return;
      case 'ping': {
        this.spawn('ping', e.x, e.y, 26, this.colorOf(e.player));
        return;
      }
    }
  }

  /** The shard's own position is stage state, so the caller supplies it. */
  shardDone(x: number, y: number): void {
    for (let i = 0; i < 3; i += 1) this.spawn('ring', x, y, 130 + i * 110, i === 1 ? WHITE : ICE, x, y, 0.55 + i * 0.2, 2);
    this.spawn('pillar', x, y, 50, ICE, x, y, 1.3);
    for (const c of METEOR_TINTS) this.burst(Mote.chip, x, 40, y, 12, 260, c, 5, 1.1, 330, 1.5);
    this.kick.trauma(0.5);
    this.kick.punch(0.05);
  }

  shardWakes(x: number, y: number): void {
    this.spawn('ring', x, y, SHARD_RADIUS * 1.6, ICE, x, y, 0.5, 2);
    this.spawn('pillar', x, y, 26, ICE, x, y, 0.8);
    this.burst(Mote.spark, x, 20, y, 18, 170, ICE, 3, 0.7, -60, 1.6);
    this.kick.trauma(0.25);
  }

  bossWakes(x: number, y: number): void {
    this.spawn('pillar', x, y, 70, HOSTILE, x, y, 1.8);
    for (let i = 0; i < 3; i += 1) this.spawn('ring', x, y, 160 + i * 130, HOSTILE, x, y, 0.6 + i * 0.25, 2.4);
    this.burst(Mote.chip, x, 14, y, 30, 300, HOSTILE, 5, 1.1, 340, 1.5);
  }

  update(dt: number): void {
    this.numberBudget = Math.min(NUMBER_BURST, this.numberBudget + dt * NUMBERS_PER_SECOND * this.b.calm);
    this.showTallies(dt);
    this.healWait -= dt;
    if (this.healed >= 1 && this.healWait <= 0) {
      const at = this.whereIs(this.localId);
      if (at && this.showNumbers) this.numbers.pop(at.x + 20, 44, at.y, Math.round(this.healed), HEAL, 10, 0.8, '+');
      this.healed = 0;
      this.healWait = 0.7;
    }
    const hero = this.whereIs(this.localId);
    for (const f of this.live) {
      if (f.t >= f.life) continue;
      f.t += dt;
      if (f.t >= f.life) continue;
      const k = f.t / f.life;
      // Enemy effects and the big moments (a level, a chest, a ping) are news. The rest is applause.
      if (f.c === HOSTILE || f.style === 'pillar' || f.style === 'ping') veil(this.b, 1);
      else {
        this.calm.weigh(f.r * f.share, k);
        const level = this.b.calm * f.share;
        veil(this.b, level, level * (hero ? overHero(Math.hypot(f.x - hero.x, f.y - hero.y), f.r) : 1));
      }
      this.draw(f, k);
    }
    veil(this.b, 1);
    this.calm.settle(dt);
    this.b.calm = this.calm.level;
  }

  private wave(f: Live, k: number, reach: number, weight: number, c: Rgb = f.c, alpha = 1): void {
    const ease = 1 - (1 - k) ** 3;
    const a = (1 - k) ** 1.4 * alpha * (f.c === HOSTILE ? f.weight > 1 ? 1 : f.weight : 0.72);
    this.b.decals.round(Shape.shock, f.x, f.y, f.r * reach * (0.25 + 0.75 * ease), c, a, 0, (3 + f.r * 0.05) * weight * (1 - k * 0.6), f.seed, 0.75);
  }

  private flash(f: Live, k: number, r: number, c: Rgb = f.c, power = 1): void {
    this.b.lights.add(f.x, f.y, r, c, (1 - k) ** 2 * 2.2 * power * Math.min(1, f.weight) * this.b.flash);
  }

  private slash(f: Live, k: number, angle: number, length: number, width: number, offset: number): void {
    const a = 1 - k;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const reach = length * (0.5 + 0.5 * Math.min(1, k * 4));
    const x = f.x2 + dx * reach * 0.5 - dy * offset;
    const y = f.y2 + dy * reach * 0.5 + dx * offset;
    this.b.shapes.streak.add(x, 17, y, angle, reach, width * a, width * a, f.c, 1, 0.9, 0, 0, 0.6);
    this.b.shapes.streak.add(x, 18, y, angle, reach * 0.9, width * a * 0.45, width * a * 0.45, WHITE, 1, 1);
  }

  private draw(f: Live, k: number): void {
    const { b } = this;
    const { shapes: s, decals } = b;
    const out = 1 - k;
    const aim = Math.atan2(f.y2 - f.y, f.x2 - f.x);
    const pop = Math.sin(Math.min(1, k * 1.6) * Math.PI);
    switch (f.style) {
      case 'bolt-hit':
        s.ring.add(f.x, 15, f.y, f.seed, 6 + k * 13, 6 + k * 13, 6 + k * 13, f.c, 1, out, 0, f.seed, 0.7);
        this.flash(f, k, 52, f.c, 0.7);
        break;
      case 'arc':
        lightning(b, f.x, 16, f.y, f.x2, 16, f.y2, f.c, 2.4 * out + 0.6, 1, f.seed);
        this.flash(f, k, 60, f.c, 0.6);
        break;
      case 'thunder':
        lightning(b, f.x + 40, 330, f.y - 60, f.x, 0, f.y, f.c, 3.6 * out + 0.5, Math.min(0.9, out * 1.2), f.seed);
        this.wave(f, k, 1, 1);
        decals.round(Shape.crack, f.x, f.y, f.r * 0.8, f.c, out, 0, 0, f.seed);
        this.flash(f, k, f.r * 3.2, f.c, 1.3);
        break;
      case 'egg-burst':
        s.puff.add(f.x, 12, f.y, f.seed, f.r * 0.62 * pop, f.r * 0.5 * pop, f.r * 0.62 * pop, WHITE, 1, out * 0.75 * b.flash);
        this.wave(f, k, 1, 1.4);
        this.flash(f, k, f.r * 2.2);
        break;
      case 'meteor-impact':
        decals.round(Shape.crack, f.x, f.y, f.r * 0.95, f.c, out, 0, 0, f.seed);
        this.wave(f, Math.min(1, k * 1.7), 1.05, 1.5);
        for (let i = 0; i < 5; i += 1) {
          const a = i * 1.257 + f.seed;
          const h = f.r * (0.55 + 0.25 * (i % 3)) * pop;
          s.flame.add(f.x + Math.cos(a) * f.r * 0.35, 0, f.y + Math.sin(a) * f.r * 0.35, a, h * 0.6, h, h * 0.6, i % 2 ? WARM : f.c, 1, 0.9);
        }
        this.flash(f, k, f.r * 3, f.c, 1.1);
        break;
      case 'slam':
      case 'boulder-impact':
        decals.round(Shape.crack, f.x, f.y, f.r * 0.9, f.c, out * 0.95, 0, 0, f.seed);
        this.wave(f, Math.min(1, k * 1.5), 1, 1.3);
        this.flash(f, k, f.r * 2, f.c, 0.8);
        break;
      case 'spear': {
        const length = Math.max(f.r, Math.hypot(f.x2 - f.x, f.y2 - f.y));
        const reach = length * Math.min(1, 0.45 + k * 1.6);
        const x = f.x + Math.cos(aim) * reach;
        const y = f.y + Math.sin(aim) * reach;
        s.streak.add(x, 15, y, aim, reach * 0.85, 11 * out, 11 * out, f.c, 1, 0.85, 0, 0, 0.6);
        s.blade.add(x, 15, y, aim, 13 * out + 3, 11, 13 * out + 2, WHITE, 1, 1, 0, 0.6);
        this.flash(f, k, 70, f.c, 0.6);
        break;
      }
      case 'claw':
        for (let i = -1; i <= 1; i += 1) this.slash(f, k, aim + 0.9, Math.max(26, f.r), 7, i * 9);
        this.flash(f, k, f.r * 1.8, f.c, 0.5);
        break;
      case 'dive':
        this.slash(f, k, 0.7 + f.seed, f.r * 1.7, 13, 0);
        this.slash(f, k, 2.4 + f.seed, f.r * 1.7, 13, 0);
        this.wave(f, k, 1, 1);
        if (aim !== 0) s.beam.add(f.x, 16, f.y, aim, Math.hypot(f.x2 - f.x, f.y2 - f.y), 5 * out, 5 * out, f.c, 1, out * 0.6, 0, 0, 0.6);
        this.flash(f, k, f.r * 2.4, f.c, 0.9);
        break;
      case 'clone-strike': {
        const length = Math.hypot(f.x2 - f.x, f.y2 - f.y);
        s.streak.add(f.x2, 18, f.y2, aim, length * out, 12 * out, 9 * out, f.c, 1, 0.8, 0, 0, 0.5);
        for (let m = -1; m <= 1; m += 2) s.blade.add(f.x2 - Math.sin(aim) * 9 * m, 20, f.y2 + Math.cos(aim) * 9 * m, aim + 2.2 * m, 13 * out, 8, 16, f.c, 1);
        this.slash(f, k, aim + 1.1, 32, 7, 0);
        break;
      }
      case 'shockwave':
      case 'ring':
        this.wave(f, k, 1, 1.2 * f.weight);
        this.flash(f, k, f.r * 1.3, f.c, 0.35);
        break;
      case 'nova':
        this.wave(f, k, 1, 1.8);
        this.wave(f, Math.min(1, k * 1.35), 0.7, 0.9, WHITE);
        s.ring.add(f.x, 14, f.y, f.seed, f.r * k, f.r * k, f.r * k, f.c, 1, out, 0, Math.PI / 2, 0.6);
        this.flash(f, k, f.r * 1.8);
        break;
      case 'explosion': {
        const quiet = Math.min(1, f.weight);
        const p = f.r * (0.35 + 0.4 * k) * Math.min(1, out * 2) * quiet;
        s.puff.add(f.x, 14, f.y, f.seed, p, p, p, k < 0.25 && quiet === 1 ? WHITE : f.c, 1, 0.85 * quiet * b.flash);
        for (let i = 0; i < 4; i += 1) {
          const a = i * 1.57 + f.seed;
          s.puff.add(f.x + Math.cos(a) * f.r * 0.55 * k, 14 + 14 * k, f.y + Math.sin(a) * f.r * 0.55 * k, a, p * 0.6, p * 0.6, p * 0.6, i % 2 ? WARM : f.c, 1, 0.75 * quiet);
        }
        this.wave(f, k, 1, 1.6);
        this.flash(f, k, f.r * 2.4, f.c, 1.1);
        break;
      }
      case 'howl':
        for (let i = 0; i < 3; i += 1) {
          const q = k * 1.5 - i * 0.25;
          if (q > 0 && q < 1) this.wave(f, q, 1.2, 1.1);
        }
        break;
      case 'blink':
      case 'pillar': {
        const wide = (f.style === 'blink' ? 15 : f.r * 1.1) * out;
        const tall = (f.style === 'blink' ? 60 : 210) * Math.min(1, k * 5);
        s.beam.add(f.x, 0, f.y, 0, tall, wide, wide, f.c, 1, 0.5 * out, Math.PI / 2, f.seed, 0.8);
        s.beam.add(f.x, 0, f.y, 0, tall, wide * 0.4, wide * 0.4, WHITE, 1, 0.8 * out, Math.PI / 2, f.seed, 0.5);
        this.flash(f, k, f.style === 'blink' ? 60 : f.r * 5, f.c, 0.8);
        break;
      }
      case 'summon':
        decals.round(Shape.swirl, f.x, f.y, f.r * Math.min(1, k * 4), f.c, out * 0.8, 0, 0, f.seed, 0.4);
        s.ring.add(f.x, 4 + k * 40, f.y, k * 6, f.r * out, f.r * out, f.r * out, f.c, 1, out, 0, Math.PI / 2, 0.6);
        this.flash(f, k, f.r * 2, f.c, 0.6);
        break;
      case 'collapse':
        if (k < 0.3) decals.round(Shape.shock, f.x, f.y, f.r * (1 - k / 0.3), WHITE, 0.9, 0, 12, f.seed, 0.6);
        else {
          const q = (k - 0.3) / 0.7;
          this.wave(f, q, 1.1, 2.4);
          this.wave(f, Math.min(1, q * 1.4), 0.75, 1.2, WHITE);
          this.flash(f, q, f.r * 2.4, f.c, 1.4);
        }
        break;
      case 'stone-ring':
        for (let i = 0; i < 9; i += 1) {
          const a = i * 0.698 + f.seed;
          s.rock.add(f.x + Math.cos(a) * f.r * k, 2 + pop * 16, f.y + Math.sin(a) * f.r * k, a, 5, 5, 5, WHITE, 0, 1, k * 9, 0, 0, 1);
        }
        this.wave(f, k, 1, 0.8);
        break;
      case 'ward-break':
        s.dome.add(f.x, 2, f.y, f.seed, f.r * (1.2 + k), f.r * (1.2 + k), f.r * (1.2 + k), ICE, 1, out * 0.4, 0, 0, 0.6);
        this.flash(f, k, 70, ICE, 0.6);
        break;
      case 'taunt':
        s.ring.add(f.x, 16, f.y, -k * 4, f.r * out + 14, f.r * out + 14, f.r * out + 14, f.c, 1, Math.min(1, k * 5), 0, Math.PI / 2, 0.4);
        decals.round(Shape.shock, f.x, f.y, f.r * out + 14, EMBER, 0.8, 0, 7, f.seed, 0.5);
        break;
      case 'reflect':
        s.ring.add(f.x, 15, f.y, aim + Math.PI / 2, 10 + k * 16, 10 + k * 16, 10 + k * 16, WHITE, 1, out, 0, 0, 0.4);
        this.flash(f, k, 60, f.c, 0.6);
        break;
      case 'feathers':
      case 'puff': {
        const p = f.r * (0.5 + 0.8 * k);
        s.puff.add(f.x, 13 + k * 10, f.y, f.seed, p, p, p, f.style === 'puff' ? DIRT : f.c, 0.4, out * 0.55);
        break;
      }
      case 'ping': {
        const beat = (f.t * 1.4) % 1;
        decals.round(Shape.dial, f.x, f.y, 24, f.c, Math.min(1, out * 4), 1, 4);
        decals.round(Shape.shock, f.x, f.y, 24 + beat * 46, f.c, (1 - beat) * Math.min(1, out * 4), 0, 5, f.seed, 0.6);
        s.gem.add(f.x, 44 + Math.sin(f.t * 5) * 5, f.y, f.t * 3, 11, 15, 11, f.c, 1);
        s.beam.add(f.x, 0, f.y, 0, 150, 5, 5, f.c, 1, 0.45 * Math.min(1, out * 4), Math.PI / 2, 0, 0.7);
        break;
      }
    }
  }
}
