import { CLASS_IDS, MAX_NIGHT, META_UPGRADES, USUAL_ASPECT, clamp, emptyProfile } from '@starbuds/shared';
import type { ClassId, ClientMessage, PlayerInput, Profile } from '@starbuds/shared';

/** Everything here takes data from a stranger: any type, any size, any value. Nothing here may throw. */

type Bag = Record<string, unknown>;

const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (bag: object, key: string): boolean => Object.prototype.hasOwnProperty.call(bag, key);
const num = (v: unknown, min: number, max: number, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;
const int = (v: unknown, min: number, max: number, fallback = min): number => Math.floor(num(v, min, max, fallback));
const isClass = (v: unknown): v is ClassId => (CLASS_IDS as readonly unknown[]).includes(v);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

const MAX_STARDUST = 1_000_000;
const MAX_NAME = 16;
const MAP_REACH = 10_000;

export function cleanName(raw: unknown): string {
  const name = Array.from(text(raw, 200).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim());
  return name.slice(0, MAX_NAME).join('').trim() || 'Critter';
}

export function cleanProfile(raw: unknown): Profile {
  const out = emptyProfile();
  if (!isBag(raw)) return out;
  out.stardust = int(raw.stardust, 0, MAX_STARDUST);
  out.nightUnlocked = int(raw.nightUnlocked, 1, MAX_NIGHT);
  out.runs = int(raw.runs, 0, MAX_STARDUST);
  out.wins = int(raw.wins, 0, out.runs);
  const ranks = isBag(raw.ranks) ? raw.ranks : {};
  for (const def of Object.values(META_UPGRADES)) {
    const rank = has(ranks, def.id) ? int(ranks[def.id], 0, def.costs.length) : 0;
    if (rank > 0) out.ranks[def.id] = rank;
  }
  const best = isBag(raw.bestByClass) ? raw.bestByClass : {};
  for (const id of CLASS_IDS) {
    const value = has(best, id) ? int(best[id], 0, MAX_STARDUST) : 0;
    if (value > 0) out.bestByClass[id] = value;
  }
  return out;
}

export function cleanInput(raw: unknown): PlayerInput | null {
  if (!isBag(raw) || typeof raw.seq !== 'number' || !Number.isSafeInteger(raw.seq) || raw.seq < 0) return null;
  let mx = num(raw.mx, -1, 1);
  let my = num(raw.my, -1, 1);
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  return {
    seq: raw.seq, mx, my, ax: num(raw.ax, -MAP_REACH, MAP_REACH), ay: num(raw.ay, -MAP_REACH, MAP_REACH),
    primary: raw.primary === true, secondary: raw.secondary === true, dash: raw.dash === true,
    ultimate: raw.ultimate === true
  };
}

/** Returns a freshly built, fully valid message, or null. `raw` is parsed JSON or a structured clone. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (!isBag(raw)) return null;
  switch (raw.type) {
    case 'hello':
      return {
        type: 'hello', protocol: int(raw.protocol, 0, 1e6), name: cleanName(raw.name),
        room: typeof raw.room === 'string' ? text(raw.room, 8).toUpperCase() : null,
        profile: cleanProfile(raw.profile), token: typeof raw.token === 'string' ? text(raw.token, 64) : null
      };
    case 'input': {
      const input = cleanInput(raw.input);
      return input && { type: 'input', input };
    }
    case 'pick-class':
      return isClass(raw.classId) ? { type: 'pick-class', classId: raw.classId } : null;
    case 'ready':
      return { type: 'ready', ready: raw.ready === true };
    case 'set-night':
      return { type: 'set-night', night: int(raw.night, 1, MAX_NIGHT) };
    case 'set-together':
      return { type: 'set-together', together: raw.together === true };
    case 'view':
      return { type: 'view', aspect: num(raw.aspect, 0.4, 4, USUAL_ASPECT) };
    case 'couch': {
      const who = typeof raw.id === 'number' ? { id: int(raw.id, 0, 99) } : {};
      if (raw.message === null) return { type: 'couch', ...who, message: null };
      const message = isBag(raw.message) && raw.message.type !== 'couch' ? parseClientMessage(raw.message) : null;
      return message && message.type !== 'couch' ? { type: 'couch', ...who, message } : null;
    }
    case 'draft-pick':
      return { type: 'draft-pick', draftId: int(raw.draftId, 0, 2 ** 31), index: int(raw.index, -1, 9, -1) };
    case 'draft-reroll':
      return { type: 'draft-reroll', draftId: int(raw.draftId, 0, 2 ** 31) };
    case 'ping-world':
      return { type: 'ping-world', x: num(raw.x, -MAP_REACH, MAP_REACH), y: num(raw.y, -MAP_REACH, MAP_REACH) };
    case 'buy-meta':
      return typeof raw.id === 'string' && has(META_UPGRADES, raw.id) ? { type: 'buy-meta', id: raw.id } : null;
    case 'pause':
      return { type: 'pause', paused: raw.paused === true };
    case 'latency':
      return { type: 'latency', time: num(raw.time, 0, Number.MAX_SAFE_INTEGER) };
    case 'start':
    case 'back-to-lobby':
    case 'abandon':
      return { type: raw.type };
    default:
      return null;
  }
}

/** Token bucket. Time comes from the caller, in milliseconds. */
export class RateLimit {
  private tokens: number;
  private last = 0;

  constructor(private readonly perSecond: number, private readonly burst: number) {
    this.tokens = burst;
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + (Math.max(0, now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
