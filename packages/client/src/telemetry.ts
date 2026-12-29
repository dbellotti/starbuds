import type { ClassId, Draft, PlayerSummary, Profile, RoomState, StagePhase } from '@starbuds/shared';

import type { Verdict } from './contracts';

/**
 * Anonymous play statistics, sent to PostHog's capture API. No library: these events and these fields are all that
 * ever leaves the browser, and public/privacy.html promises so. Change the two together. Never send names, room codes
 * or anything typed.
 */

/** The project's public key. It can only add events, not read them, so it is safe to ship. Empty sends nothing. */
const PROJECT_KEY: string = 'phc_A3zJcLyUTVS7dBYC8xgRXjQJq9xMoqbHvqj2QWGwawMj';
const ENDPOINT = 'https://us.i.posthog.com/i/v0/e/';
const ID_KEY = 'starbuds.stats-id';
const MAKER_KEY = 'starbuds.maker';
/**
 * Typed as a room code, or opened as ?room=MINE: this browser belongs to somebody who makes the game, and the report
 * leaves out everything it ever sent. Real codes have no vowels.
 */
export const MAKER_CODE = 'MINE';
/** Frames slower than this count as slow: under 30 a second. */
const SLOW_FRAME = 1 / 29;

type Value = string | number | boolean | null | string[] | Record<string, number>;
type Fields = Record<string, Value>;
export type Send = (event: string, fields: Fields) => void;
export type RunResult = 'won' | 'died' | 'left' | 'disconnected' | 'closed';

interface Run {
  /** Ties the events of one run together. Random; says nothing about the room or the player. */
  id: string;
  hero: ClassId;
  solo: boolean;
  /** Somebody else played at this computer. */
  couch: boolean;
  together: boolean;
  players: number;
  host: boolean;
  night: number;
  seconds: number;
  stage: number;
  phase: StagePhase;
  level: number;
  /** Sum of every Silo rank bought: how much stronger than new this hero started. */
  silo: number;
  build: string[];
  frames: number;
  slow: number;
}

/** Works out runs starting and ending from what the app sees anyway. */
export class Telemetry {
  private run: Run | null = null;
  private runs = 0;
  private quitting = false;
  private draft: Draft | null = null;
  private draftAt = 0;
  /** The finished run a verdict belongs to. */
  private last: Run | null = null;

  constructor(private readonly send: Send, private readonly context: () => Fields, private readonly now = (): number => performance.now() / 1000) {}

  opened(returning: boolean): void {
    this.send('game_opened', { ...this.context(), returning });
  }

  /** The player asked to give up, so the summary that follows is not a death. */
  quit(): void {
    this.quitting = true;
  }

  /** Cards appeared, or (null) went away. */
  offered(draft: Draft | null): void {
    this.draft = draft;
    this.draftAt = this.now();
  }

  /** `index` null: rerolled. */
  chose(draftId: number, index: number | null): void {
    const { run, draft } = this;
    if (!run || !draft || draft.id !== draftId) return;
    this.draft = null;
    this.send('card_chosen', {
      ...this.context(), ...this.about(run), kind: draft.kind, picked: index === null ? null : draft.cards[index]?.id ?? null,
      offered: draft.cards.map((c) => c.id), rerolled: index === null, stage: run.stage + 1, level: run.level,
      seconds: Math.round(run.seconds), thought_seconds: Math.round((this.now() - this.draftAt) * 10) / 10
    });
  }

  rated(verdict: Verdict): void {
    if (this.last) this.send('run_rated', { ...this.context(), ...this.about(this.last), verdict, stage: this.last.stage + 1 });
    this.last = null;
  }

  room(room: RoomState, localId: number, profile: Profile): void {
    const me = room.players.find((p) => p.id === localId);
    if (room.phase === 'playing') {
      if (!me) return;
      if (this.run) {
        this.run.build = me.build;
        return;
      }
      this.quitting = false;
      this.last = null;
      this.run = {
        id: randomId(), phase: 'intro', build: me.build, silo: Object.values(profile.ranks).reduce((a, b) => a + b, 0),
        hero: me.classId, solo: room.solo, couch: room.players.some((p) => p.couch === localId), together: room.together, players: room.players.length, host: me.isHost, night: room.night,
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
    if (mine) {
      this.run.level = mine.level;
      this.run.build = mine.build;
      this.stages(this.run, mine);
    }
    const result = summary.victory ? 'won' : this.quitting ? 'left' : 'died';
    this.last = this.run;
    this.ended(result, {
      killed_by: result === 'died' ? summary.killedBy : null, kills: mine?.kills ?? 0, damage: mine?.damage ?? 0,
      damage_taken: mine?.damageTaken ?? 0, revives: mine?.revives ?? 0
    });
  }

  private stages(run: Run, mine: PlayerSummary): void {
    for (const s of mine.stages) {
      this.send('stage_ended', {
        ...this.context(), ...this.about(run), stage: s.stage + 1, cleared: s.cleared, hunt_seconds: s.huntSeconds, boss_seconds: s.bossSeconds,
        level: s.level, damage: s.damage, damage_taken: s.taken, downs: s.downs, hurt_by: s.hurtBy,
        worst: Object.entries(s.hurtBy).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      });
    }
  }

  /** Once per drawn frame of an unpaused run. */
  frame(dt: number, stage: number, phase: StagePhase, level: number): void {
    const run = this.run;
    if (!run) return;
    run.seconds += dt;
    run.stage = stage;
    run.phase = phase;
    run.level = level;
    run.frames += 1;
    if (dt > SLOW_FRAME) run.slow += 1;
  }

  ended(result: RunResult, more: Fields = {}): void {
    const run = this.run;
    if (!run) return;
    this.run = null;
    this.send('run_ended', {
      ...this.context(), ...this.about(run), result, stage: run.stage + 1, phase: run.phase, build: run.build, level: run.level, seconds: Math.round(run.seconds),
      fps: run.seconds > 0 ? Math.round(run.frames / run.seconds) : 0,
      slow_frames_percent: run.frames > 0 ? Math.round((run.slow / run.frames) * 100) : 0, ...more
    });
  }

  private about(run: Run): Fields {
    return {
      run_id: run.id, silo: run.silo, hero: run.hero, mode: run.solo ? (run.couch ? 'couch' : 'solo') : run.couch ? 'couch and co-op' : 'co-op', together: run.together, players: run.players, host: run.host, night: run.night, run_this_visit: this.runs
    };
  }
}

let id = '';

const randomId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** A random number for this browser, so that coming back tomorrow counts as coming back. */
function browserId(): string {
  try {
    const known = localStorage.getItem(ID_KEY);
    if (known) return known;
    const made = randomId();
    localStorage.setItem(ID_KEY, made);
    return made;
  } catch {
    return randomId();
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

export function isMaker(): boolean {
  try {
    return localStorage.getItem(MAKER_KEY) !== null;
  } catch {
    return false;
  }
}

export function setMaker(on: boolean): void {
  try {
    if (on) localStorage.setItem(MAKER_KEY, '1');
    else localStorage.removeItem(MAKER_KEY);
  } catch {
    // Then it cannot be remembered.
  }
}

export function forgetBrowser(): void {
  id = '';
  try {
    localStorage.removeItem(ID_KEY);
  } catch {
    // Nothing was kept.
  }
}
