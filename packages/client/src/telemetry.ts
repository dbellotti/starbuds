import type { ClassId, RoomState } from '@starbuds/shared';

/**
 * Anonymous play statistics, sent to PostHog's capture API. No library: these events and these fields are all that
 * ever leaves the browser, and public/privacy.html promises so. Change the two together. Never send names, room codes
 * or anything typed.
 */

/** The project's public key. It can only add events, not read them, so it is safe to ship. Empty sends nothing. */
const PROJECT_KEY: string = 'phc_A3zJcLyUTVS7dBYC8xgRXjQJq9xMoqbHvqj2QWGwawMj';
const ENDPOINT = 'https://us.i.posthog.com/i/v0/e/';
const ID_KEY = 'starbuds.stats-id';
/** Frames slower than this count as slow: under 30 a second. */
const SLOW_FRAME = 1 / 29;

type Fields = Record<string, string | number | boolean | null>;
export type Send = (event: string, fields: Fields) => void;
export type RunResult = 'won' | 'died' | 'left' | 'disconnected' | 'closed';

interface Run {
  hero: ClassId;
  solo: boolean;
  players: number;
  host: boolean;
  night: number;
  seconds: number;
  stage: number;
  level: number;
  frames: number;
  slow: number;
}

/** Works out runs starting and ending from what the app sees anyway. */
export class Telemetry {
  private run: Run | null = null;
  private runs = 0;
  private quitting = false;

  constructor(private readonly send: Send, private readonly context: () => Fields) {}

  opened(returning: boolean): void {
    this.send('game_opened', { ...this.context(), returning });
  }

  /** The player asked to give up, so the summary that follows is not a death. */
  quit(): void {
    this.quitting = true;
  }

  room(room: RoomState, localId: number): void {
    const me = room.players.find((p) => p.id === localId);
    if (room.phase === 'playing') {
      if (this.run || !me) return;
      this.quitting = false;
      this.run = {
        hero: me.classId, solo: room.solo, players: room.players.length, host: me.isHost, night: room.night,
        seconds: 0, stage: 0, level: 1, frames: 0, slow: 0
      };
      this.runs += 1;
      this.send('run_started', { ...this.context(), ...this.about(this.run) });
      return;
    }
    if (!this.run) return;
    const summary = room.phase === 'summary' ? room.summary : null;
    if (!summary) return this.ended('left');
    const mine = summary.players.find((p) => p.id === localId);
    this.run.stage = summary.stage;
    if (mine) this.run.level = mine.level;
    const result = summary.victory ? 'won' : this.quitting ? 'left' : 'died';
    this.ended(result, { killed_by: result === 'died' ? summary.killedBy : null, kills: mine?.kills ?? 0 });
  }

  /** Once per drawn frame of an unpaused run. */
  frame(dt: number, stage: number, level: number): void {
    const run = this.run;
    if (!run) return;
    run.seconds += dt;
    run.stage = stage;
    run.level = level;
    run.frames += 1;
    if (dt > SLOW_FRAME) run.slow += 1;
  }

  ended(result: RunResult, more: Fields = {}): void {
    const run = this.run;
    if (!run) return;
    this.run = null;
    this.send('run_ended', {
      ...this.context(), ...this.about(run), result, stage: run.stage + 1, level: run.level, seconds: Math.round(run.seconds),
      fps: run.seconds > 0 ? Math.round(run.frames / run.seconds) : 0,
      slow_frames_percent: run.frames > 0 ? Math.round((run.slow / run.frames) * 100) : 0, ...more
    });
  }

  private about(run: Run): Fields {
    return {
      hero: run.hero, mode: run.solo ? 'solo' : 'co-op', players: run.players, host: run.host, night: run.night, run_this_visit: this.runs
    };
  }
}

let id = '';

/** A random number for this browser, so that coming back tomorrow counts as coming back. */
function browserId(): string {
  const fresh = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try {
    const known = localStorage.getItem(ID_KEY);
    if (known) return known;
    const made = fresh();
    localStorage.setItem(ID_KEY, made);
    return made;
  } catch {
    return fresh();
  }
}

/** Real visitors on the real site only: not dev servers, automated browsers, or anyone whose browser says no. */
function allowed(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return PROJECT_KEY !== '' && import.meta.env.PROD && location.protocol === 'https:' && !nav.webdriver
    && !nav.globalPrivacyControl && nav.doNotTrack !== '1';
}

export function createSender(wanted: () => boolean): Send {
  return (event, fields) => {
    if (!wanted() || !allowed()) return;
    id ||= browserId();
    void fetch(ENDPOINT, {
      method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload(PROJECT_KEY, id, event, fields))
    }).catch(() => {});
  };
}

/** Exported for tests. The `$` fields tell PostHog to keep no address, look up no place and build no profile. */
export function payload(key: string, browser: string, event: string, fields: Fields): object {
  return {
    api_key: key, event, distinct_id: browser,
    properties: { ...fields, $process_person_profile: false, $geoip_disable: true, $ip: '0.0.0.0' }
  };
}

export function forgetBrowser(): void {
  id = '';
  try {
    localStorage.removeItem(ID_KEY);
  } catch {
    // Nothing was kept.
  }
}
