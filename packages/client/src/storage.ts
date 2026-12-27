import { emptyProfile } from '@starbuds/shared';
import type { Profile } from '@starbuds/shared';

import { DEFAULT_SETTINGS, type Settings } from './contracts';

const PROFILE_KEY = 'starbuds.profile';
const SETTINGS_KEY = 'starbuds.settings';

/** Private browsing and full quotas must never stop the game. */
function read<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? { ...fallback, ...parsed } : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Progress simply lasts for this session.
  }
}

export const loadProfile = (): Profile => read(PROFILE_KEY, emptyProfile());
export const saveProfile = (profile: Profile): void => write(PROFILE_KEY, profile);
export const loadSettings = (): Settings => read(SETTINGS_KEY, DEFAULT_SETTINGS);
export const saveSettings = (settings: Settings): void => write(SETTINGS_KEY, settings);
