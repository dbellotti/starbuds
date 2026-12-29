import {
  CLASSES, DASH_SPEED, DASH_TIME, MUTATIONS, PLAYER_RADIUS, REVIVE_RADIUS, SHARD_RADIUS, STAGE_SECONDS, emptyInput, tileAt, blocksWalk
} from '@starbuds/shared';
import type { ClassId, DraftCard, PlayerInput } from '@starbuds/shared';

import { FlowField } from './enemies/nav';
import type { Enemy, Player, Projectile, Zone } from './types';
import type { World } from './world';
import { inZone } from './zones';

/** Everything that separates a careful player from a careless one. */
export interface BotSkill {
  /** Seconds before a new telegraph is noticed. */
  reaction: number;
  /** 0..1 chance, per threat, that the bot reads it at all. */
  attention: number;
  /** Radians of aim error at worst. */
  aimError: number;
  /** Ticks between changes of mind about where to walk. */
  tempo: number;
  /** Take cards at random: how card strength is measured without the bot's own taste in the way. */
  randomDraft?: boolean;
  /** 0..1 share of puddles, fires and other lasting ground it walks into without a thought. */
  heedless?: number;
  /** Heads for the shards this many times sooner than is wise. */
  rush?: number;
}

export const BOT_SKILL: Record<'newcomer' | 'novice' | 'decent' | 'expert', BotSkill> = {
  /** Fitted to the first real players: few of them left the farm, and most fell inside three minutes. */
  newcomer: { reaction: 0.65, attention: 0.32, aimError: 0.34, tempo: 15, heedless: 0.7, rush: 1.7, randomDraft: true },
  novice: { reaction: 0.5, attention: 0.4, aimError: 0.24, tempo: 11 },
  decent: { reaction: 0.38, attention: 0.62, aimError: 0.14, tempo: 7 },
  expert: { reaction: 0.22, attention: 0.92, aimError: 0.05, tempo: 3 }
};

/** [distance it likes to fight at, furthest it will attack from] */
const STANCE: Record<ClassId, readonly [number, number]> = { hen: [225, 345], frog: [38, 62], bat: [110, 145], snake: [135, 225] };

interface Mind {
  levelVersion: number;
  goalKey: string;
  field: FlowField;
  tilt: number;
  strafe: number;
  mx: number;
  my: number;
  risk: number;
  draftWait: number;
  /** Stuck detection. */
  sx: number;
  sy: number;
  still: number;
}
const minds = new WeakMap<World, Map<number, Mind>>();

function mindFor(w: World, id: number): Mind {
  let all = minds.get(w);
  if (!all) {
    all = new Map<number, Mind>();
    minds.set(w, all);
  }
  let m = all.get(id);
  if (!m || m.levelVersion !== w.levelVersion) {
    m = {
      levelVersion: w.levelVersion, goalKey: '', field: new FlowField(w.level), tilt: 0, strafe: 1, mx: 0, my: 0, risk: 0,
      draftWait: 0, sx: 0, sy: 0, still: 0
    };
    all.set(id, m);
  }
  return m;
}

/** Deterministic noise that does not touch the world's own RNG, so a bot never changes what the night does. */
function noise(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const DIRECTIONS = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2), Math.sin((i / 16) * Math.PI * 2)]);

/**
 * One tick of a competent player. Pure with respect to the sim apart from answering this player's open draft.
 * Call once per tick, before `world.step()`.
 */
export function botInput(w: World, playerId: number, skill: BotSkill = BOT_SKILL.decent): PlayerInput {
  const input = emptyInput();
  input.seq = w.tick;
  const p = w.player(playerId);
  if (!p) return input;
  const m = mindFor(w, playerId);
  botDraft(w, playerId, skill.randomDraft);
  if (p.status !== 'alive') return input;

  const threats = noticed(w, p, skill);
  const foe = pickFoe(w, p);
  const goal = pickGoal(w, p, foe, skill.rush);
  steer(w, p, m, input, goal, foe, threats, skill);
  aim(w, p, input, foe, skill);
  if (input.dash && p.dashHeld) input.dash = false;
  return input;
}

/* ----- Drafts ----- */

const LIKES: Record<ClassId, readonly string[]> = {
  hen: ['storm', 'foresight', 'brood'], frog: ['quake', 'ironhide', 'frenzy'],
  bat: ['rend', 'fortune', 'shadow'], snake: ['gravity', 'rampart', 'harvest']
};
const RARITY_VALUE = { common: 1, rare: 1.6, epic: 2.6, skill: 2, capstone: 6 } as const;
const TASTE: Record<string, number> = {
  'swollen-lobe': 1, twitch: 0.8, overmind: 1.5, 'split-thought': 1, 'psi-leech': 1, 'extra-hearts': 0.5, 'moss-coat': 0.6,
  shell: 0.4, lodestone: -0.4, 'glass-skull': -0.8, 'time-debt': -0.5
};

function cardValue(w: World, p: Player, card: DraftCard): number {
  let value: number = RARITY_VALUE[card.rarity] + noise(w.seed ^ p.id, card.id.length * 31 + p.buildOrder.length) * 0.8;
  if (card.kind === 'skill') {
    const [, branch, tier] = card.id.split('.');
    // Different seeds favour different branches, so a sample of runs covers the whole tree.
    const favourite = LIKES[p.classId][Math.floor(noise(w.seed, p.id) * 3)];
    value += Number(tier) * 0.35 + (branch === favourite ? 2.5 : 0);
  } else {
    value += TASTE[card.id] ?? 0;
    if ((MUTATIONS[card.id].mods?.maxHp ?? 0) < 0) value -= 0.6;
  }
  return value;
}

/** Answers an open draft after a short think. Returns true when a card was taken. */
export function botDraft(w: World, playerId: number, random = false): boolean {
  const draft = w.drafts.get(playerId);
  const p = w.player(playerId);
  if (!draft || !p) return false;
  const m = mindFor(w, playerId);
  m.draftWait += 1;
  if (m.draftWait < (w.solo ? 2 : 45)) return false;
  m.draftWait = 0;
  let best = 0;
  let bestValue = -Infinity;
  draft.cards.forEach((card, i) => {
    const value = random ? noise(draft.id, w.seed + i * 7919) : cardValue(w, p, card);
    if (value <= bestValue) return;
    bestValue = value;
    best = i;
  });
  return w.pickDraft(playerId, draft.id, best);
}

/* ----- What to do ----- */

/** Stage seconds before a bot goes for its 1st, 2nd and 3rd shard. */
const FARM_UNTIL = [25, 80, 140, 0];

interface Goal {
  key: string;
  x: number;
  y: number;
  /** Close enough. */
  reach: number;
  /** How much it matters against fighting comfortably, 0..1. */
  urge: number;
}

function pickGoal(w: World, p: Player, foe: Enemy | null, rush = 1): Goal | null {
  const { stage } = w;
  for (const mate of w.players) {
    if (mate.status === 'downed' && mate.bleedout > 1) {
      return { key: `mate${mate.id}`, x: mate.x, y: mate.y, reach: REVIVE_RADIUS * 0.6, urge: 1 };
    }
  }
  if (p.hp < p.stats.maxHp * 0.6) {
    for (const item of w.pickups) {
      if (item.kind === 'berry' && !item.dead && Math.hypot(item.x - p.x, item.y - p.y) < 420) {
        return { key: `berry${item.id}`, x: item.x, y: item.y, reach: 6, urge: 0.9 };
      }
    }
  }
  for (const item of w.pickups) {
    if (item.kind === 'chest' && !item.dead) return { key: `chest${item.id}`, x: item.x, y: item.y, reach: 6, urge: 0.7 };
  }
  if (stage.rift) return { key: 'rift', x: stage.rift.x, y: stage.rift.y, reach: 20, urge: 1 };
  if (stage.phase === 'boss') {
    const boss = w.enemy(stage.bossId);
    if (boss && Math.hypot(boss.x - p.x, boss.y - p.y) > 330) {
      return { key: `boss${Math.round(boss.x / 64)}:${Math.round(boss.y / 64)}`, x: boss.x, y: boss.y, reach: 230, urge: 0.8 };
    }
    return null;
  }
  // Levels are worth having: farm between shards instead of rushing an underpowered build to the boss.
  const taken = stage.shards.reduce((n, s) => n + (s.done ? 1 : 0), 0);
  const elapsed = STAGE_SECONDS - stage.timer;
  if (stage.phase === 'hunt' && elapsed < FARM_UNTIL[taken] / rush && !stage.shards.some((s) => s.active)) {
    let mote = null;
    let near = 300;
    for (const item of w.pickups) {
      const d = Math.hypot(item.x - p.x, item.y - p.y);
      if (item.dead || d >= near) continue;
      near = d;
      mote = item;
    }
    if (mote) return { key: `mote${mote.id}`, x: mote.x, y: mote.y, reach: 10, urge: 0.45 };
    if (foe) return null;
  }
  // Everyone heads for the same shard: nearest to the group, by distance.
  let best = -1;
  let bestD = Infinity;
  const living = w.livingPlayers();
  stage.shards.forEach((s, i) => {
    if (s.done) return;
    let d = 0;
    for (const mate of living) d += Math.hypot(s.x - mate.x, s.y - mate.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  if (best >= 0) {
    const s = stage.shards[best];
    // Mops up a little before starting a surge.
    const busy = foe !== null && w.enemies.length > 14 && !s.active;
    return { key: `shard${best}`, x: s.x, y: s.y, reach: SHARD_RADIUS * 0.55, urge: s.active ? 0.85 : busy ? 0.35 : 0.65 };
  }
  return null;
}

function pickFoe(w: World, p: Player): Enemy | null {
  const [, range] = STANCE[p.classId];
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of w.enemies) {
    if (e.dead || e.action === 'hidden') continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - e.radius;
    if (d > 380) continue;
    let score = d + (d > range ? 60 : 0);
    if (e.id === w.stage.bossId) score -= 90;
    if (e.kind === 'owl' || e.elite) score -= 35;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/* ----- Danger ----- */

function noticed(w: World, p: Player, skill: BotSkill): Zone[] {
  const out: Zone[] = [];
  for (const z of w.zones) {
    if (!z.hostile || z.dead) continue;
    const reach = Math.max(z.radius, z.length) + 160;
    if (Math.abs(z.x - p.x) > reach || Math.abs(z.y - p.y) > reach) continue;
    if (z.t < skill.reaction && z.life > skill.reaction) continue;
    if (noise(z.id, p.id) > skill.attention && z.kind.startsWith('warn')) continue;
    if (!z.kind.startsWith('warn') && noise(z.id, p.id + 77) < (skill.heedless ?? 0)) continue;
    out.push(z);
  }
  return out;
}

function incoming(w: World, p: Player, skill: BotSkill): Projectile[] {
  return w.projectiles.filter(
    (s) => s.hostile && s.collides && !s.dead && Math.abs(s.x - p.x) < 220 && Math.abs(s.y - p.y) < 220 &&
      noise(s.id, p.id) <= skill.attention
  );
}

/** Cost of being at a point `ahead` seconds from now. */
function danger(
  w: World, p: Player, x: number, y: number, ahead: number, zones: Zone[], shots: Projectile[]
): number {
  let cost = 0;
  for (const z of zones) {
    if (z.kind === 'gravity') {
      cost += inZone(z, x, y) ? 0.6 : 0;
      continue;
    }
    if (!inZone(z, x, y, PLAYER_RADIUS + 4)) continue;
    if (z.kind.startsWith('warn')) {
      const left = z.life - z.t;
      cost += left < ahead - 0.15 ? 0 : 5 + 5 * (1 - Math.min(1, left));
    } else cost += z.kind === 'beam' ? 9 : 2.5;
  }
  for (const s of shots) {
    const r = s.radius + PLAYER_RADIUS + 5;
    const dx = s.x + s.vx * ahead - x;
    const dy = s.y + s.vy * ahead - y;
    if (dx * dx + dy * dy < r * r) cost += 5;
  }
  return cost;
}

function crowding(p: Player, near: Enemy[], x: number, y: number): number {
  const melee = p.classId === 'frog';
  let cost = 0;
  for (const e of near) {
    const d = Math.hypot(e.x - x, e.y - y) - e.radius - PLAYER_RADIUS;
    const comfort = e.kind === 'crow' ? 30 : melee ? 6 : 55;
    if (d < comfort) cost += ((comfort - d) / comfort) * (e.kind === 'crow' ? 1.5 : 1);
  }
  return cost;
}

function steer(
  w: World, p: Player, m: Mind, input: PlayerInput, goal: Goal | null, foe: Enemy | null, zones: Zone[],
  skill: BotSkill
): void {
  let gx = 0;
  let gy = 0;
  let urge = 0;
  let arriving = false;
  if (goal) {
    if (m.goalKey !== goal.key) {
      m.goalKey = goal.key;
      m.field.compute([goal]);
    }
    const d = Math.hypot(goal.x - p.x, goal.y - p.y);
    arriving = d < goal.reach + 40;
    if (d > goal.reach) {
      urge = goal.urge;
      const out = { x: (goal.x - p.x) / d, y: (goal.y - p.y) / d };
      if (Math.hypot(p.x - m.sx, p.y - m.sy) > 12) {
        m.sx = p.x;
        m.sy = p.y;
        m.still = 0;
      } else m.still += 1;
      if (m.still > 45 || !m.field.clearLine(p.x, p.y, goal.x, goal.y, PLAYER_RADIUS + 1)) m.field.direction(p.x, p.y, out);
      gx = out.x;
      gy = out.y;
    }
  }

  const [like] = STANCE[p.classId];
  let fx = 0;
  let fy = 0;
  if (foe) {
    const dx = foe.x - p.x;
    const dy = foe.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const want = like + foe.radius;
    // A hurt melee fighter backs off until something turns up.
    const shy = p.hp < p.stats.maxHp * 0.3 ? 70 : 0;
    const pullIn = Math.max(-1, Math.min(1, (d - want - shy) / 45));
    if (noise(Math.floor(w.tick / 50), p.id) > 0.5) m.strafe = 1;
    else m.strafe = -1;
    fx = (dx / d) * pullIn - (dy / d) * m.strafe * 0.55;
    fy = (dy / d) * pullIn + (dx / d) * m.strafe * 0.55;
  }

  if (m.still > 45 && (gx !== 0 || gy !== 0)) {
    // Wedged between a wall and good advice: follow the path and nothing else.
    input.mx = gx;
    input.my = gy;
    if (m.still > 75) m.still = 0;
    return;
  }

  const near: Enemy[] = [];
  for (const e of w.enemies) {
    if (!e.dead && e.action !== 'hidden' && Math.abs(e.x - p.x) < 150 && Math.abs(e.y - p.y) < 150) near.push(e);
  }

  const shots = incoming(w, p, skill);
  // Close to where it is going it steers every tick and forgets its momentum, or it would orbit the spot.
  if (arriving) {
    m.mx = 0;
    m.my = 0;
  }
  if (!arriving && skill.tempo > 1 && (w.tick + p.id) % skill.tempo !== 0) {
    input.mx = m.mx;
    input.my = m.my;
    if (p.dashCharges > 0 && !p.dashHeld) dodge(w, p, input, zones, near, m.risk, shots);
    return;
  }

  const speed = p.stats.moveSpeed;
  const here = danger(w, p, p.x, p.y, 0.3, zones, shots);
  let best = -Infinity;
  let bx = 0;
  let by = 0;
  let bestDanger = here;
  for (let i = -1; i < DIRECTIONS.length; i += 1) {
    const dx = i < 0 ? 0 : DIRECTIONS[i][0];
    const dy = i < 0 ? 0 : DIRECTIONS[i][1];
    let risk = 0;
    let blocked = 0;
    for (const ahead of [0.15, 0.35, 0.6]) {
      const x = p.x + dx * speed * ahead;
      const y = p.y + dy * speed * ahead;
      if (i >= 0 && blocksWalk(tileAt(w.level, x + dx * 9, y + dy * 9))) {
        blocked += 1;
        continue;
      }
      risk += danger(w, p, x, y, ahead, zones, shots);
    }
    const crowd = crowding(p, near, p.x + dx * speed * 0.35, p.y + dy * speed * 0.35);
    const score =
      (dx * gx + dy * gy) * urge * 2.2 + (dx * fx + dy * fy) * (1 - urge * 0.75) * 1.4 - risk * 1.1 - crowd * 0.9 -
      blocked * 1.3 + (dx * m.mx + dy * m.my) * 0.25;
    if (score > best) {
      best = score;
      bx = dx;
      by = dy;
      bestDanger = risk / 3;
    }
  }
  m.mx = bx;
  m.my = by;
  m.risk = bestDanger;
  input.mx = bx;
  input.my = by;
  if (p.dashCharges > 0 && !p.dashHeld) dodge(w, p, input, zones, near, bestDanger, shots);
}

/** Dash only when walking will not do: something lands within the dash's reach in time. */
function dodge(w: World, p: Player, input: PlayerInput, zones: Zone[], near: Enemy[], walking: number, shots: Projectile[]): void {
  let imminent = false;
  for (const z of zones) {
    if (!inZone(z, p.x, p.y, PLAYER_RADIUS)) continue;
    if (z.kind === 'beam') imminent = true;
    else if (z.kind.startsWith('warn') && z.life - z.t < 0.28) imminent = true;
  }
  if (!imminent) {
    for (const s of shots) {
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d < 46 && dx * s.vx + dy * s.vy > 0.8 * d * Math.hypot(s.vx, s.vy)) imminent = walking > 1.2;
    }
  }
  const swarmed = near.length >= 5 && crowding(p, near, p.x, p.y) > 4 && p.classId !== 'frog';
  if (!imminent && !swarmed) return;
  const length = DASH_SPEED * DASH_TIME;
  let best = -Infinity;
  for (const [dx, dy] of DIRECTIONS) {
    const x = p.x + dx * length;
    const y = p.y + dy * length;
    if (blocksWalk(tileAt(w.level, x, y)) || blocksWalk(tileAt(w.level, p.x + dx * length * 0.5, p.y + dy * length * 0.5))) continue;
    const score = -danger(w, p, x, y, DASH_TIME, zones, shots) - crowding(p, near, x, y) + (dx * input.mx + dy * input.my) * 0.5;
    if (score > best) {
      best = score;
      input.mx = dx;
      input.my = dy;
    }
  }
  input.dash = best > -Infinity;
}

/* ----- Fighting ----- */

function aim(w: World, p: Player, input: PlayerInput, foe: Enemy | null, skill: BotSkill): void {
  if (!foe) {
    input.ax = p.x + (input.mx || 1) * 100;
    input.ay = p.y + input.my * 100;
    return;
  }
  const dx = foe.x - p.x;
  const dy = foe.y - p.y;
  const d = Math.hypot(dx, dy);
  const flight = p.classId === 'frog' ? 0.05 : p.classId === 'snake' ? 0.35 : d / 480;
  const x = foe.x + foe.vx * flight;
  const y = foe.y + foe.vy * flight;
  const error = (noise(Math.floor(w.tick / 9), p.id * 7) - 0.5) * 2 * skill.aimError;
  const a = Math.atan2(y - p.y, x - p.x) + error;
  const r = Math.hypot(x - p.x, y - p.y);
  input.ax = p.x + Math.cos(a) * r;
  input.ay = p.y + Math.sin(a) * r;

  const [, range] = STANCE[p.classId];
  const body = d - foe.radius;
  input.primary = body < range;
  const big = foe.elite || foe.boss;
  let around = 0;
  for (const e of w.enemies) if (!e.dead && Math.hypot(e.x - foe.x, e.y - foe.y) < 95) around += 1;

  if (p.secondaryCd <= 0) {
    if (p.classId === 'snake') input.secondary = p.hp < p.stats.maxHp * 0.75 && w.enemies.length > 4;
    else if (p.classId === 'bat') input.secondary = body < 220 && (big || around >= 2) && foe.action !== 'windup';
    else if (p.classId === 'frog') input.secondary = body < 190 && body > 30 && (big || around >= 2 || body > 90);
    else input.secondary = body < 260 && (big || around >= 3);
  }
  if (p.ult >= 1 && !p.prev.ultimate) input.ultimate = body < 260 && (foe.boss || around >= 5 || (foe.elite && around >= 3));
}

export const botName = (classId: ClassId): string => CLASSES[classId].hero;
