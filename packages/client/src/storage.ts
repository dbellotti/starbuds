import { emptyProfile } from '@starbuds/shared';
import type { Profile } from '@starbuds/shared';

import { DEFAULT_SETTINGS, type Settings } from './contracts';

const PROFILE_KEY = 'starbuds.profile';
const SETTINGS_KEY = 'starbuds.settings';
/** Friends who play at this computer: the last ones' names, and progress for each name. */
const GUEST_KEY = 'starbuds.guest';
const guestKey = (name: string): string => `${GUEST_KEY}.${name.toLowerCase()}`;
const QUALITIES: readonly unknown[] = ['auto', 'low', 'medium', 'high'];

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Private browsing, full quotas and hand-edited or half-written saves must never stop the game. */
function read(key: string): Bag {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isBag(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Progress simply lasts for this session.
  }
}

const count = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

function counts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isBag(v)) for (const [id, n] of Object.entries(v)) if (count(n, 0) > 0) out[id] = count(n, 0);
  return out;
}

/** Types only: the room checks every number against the rules when a session starts. */
export function cleanProfile(raw: Bag): Profile {
  const base = emptyProfile();
  return {
    version: 1, stardust: count(raw.stardust, base.stardust), ranks: counts(raw.ranks),
    nightUnlocked: Math.max(1, count(raw.nightUnlocked, base.nightUnlocked)), runs: count(raw.runs, base.runs),
    wins: count(raw.wins, base.wins), bestByClass: counts(raw.bestByClass)
  };
}

export function cleanSettings(raw: Bag): Settings {
  const out: Bag = { ...DEFAULT_SETTINGS };
  for (const [id, standard] of Object.entries(DEFAULT_SETTINGS)) {
    const v = raw[id];
    if (typeof standard === 'boolean' && typeof v === 'boolean') out[id] = v;
    else if (typeof standard === 'number' && typeof v === 'number' && Number.isFinite(v)) out[id] = Math.max(0, Math.min(1, v));
    else if (id === 'quality' && QUALITIES.includes(v)) out[id] = v;
  }
  return out as unknown as Settings;
}

export const loadProfile = (): Profile => cleanProfile(read(PROFILE_KEY));
export const saveProfile = (profile: Profile): void => write(PROFILE_KEY, profile);
export const loadGuest = (name: string): Profile => cleanProfile(read(guestKey(name)));
export function saveGuest(name: string, profile: Profile): void {
  write(guestKey(name), profile);
}
/** Whoever sat here last, in order. Older saves knew only one. */
export function lastGuests(): string[] {
  const { name, names } = read(GUEST_KEY);
  return (Array.isArray(names) ? names : [name]).map((n: unknown) => (typeof n === 'string' ? n : ''));
}
/** Keeps the names of seats that are empty this time. */
export function saveGuestNames(names: readonly string[]): void {
  write(GUEST_KEY, { names: [...names, ...lastGuests().slice(names.length)] });
}
export const loadSettings = (): Settings => cleanSettings(read(SETTINGS_KEY));
export const saveSettings = (settings: Settings): void => write(SETTINGS_KEY, settings);
