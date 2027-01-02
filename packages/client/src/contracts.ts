/**
 * Seams between client workstreams. `app.ts` wires them together; nothing else imports across folders.
 *
 *   net/    -> NetClient      connection, prediction, interpolation, solo worker
 *   input/  -> InputSource    keyboard+mouse, gamepad, touch
 *   render/ -> GameRenderer   world, creatures, VFX, camera
 *   audio/  -> AudioEngine    music + SFX
 *   ui/     -> GameUi         DOM: title, lobby, HUD, drafts, menus, summary
 */
import { MAX_BLEEDS, STAGES } from '@starbuds/shared';
import type {
  EnemySnap, PlayerSnap,
  ClassId, ClientMessage, CouchMessage, Draft, GameEvent, LevelData, PlayerInput, Profile, RoomState, ServerMessage, Snapshot
} from '@starbuds/shared';

/* ---------- Settings, persisted in localStorage ---------- */

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  quality: 'auto' | 'low' | 'medium' | 'high';
  screenShake: number; // 0..1
  damageNumbers: boolean;
  reducedFlashing: boolean;
  /** Aim at the nearest enemy and hold primary while it is in range. A mouse still aims the skills. */
  autoFire: boolean;
  showStats: boolean;
  /** Send anonymous play statistics; see telemetry.ts. */
  shareStats: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8, music: 0.7, sfx: 0.8, quality: 'auto', screenShake: 1, damageNumbers: true, reducedFlashing: false,
  autoFire: false, showStats: false, shareStats: true
};

export type Verdict = 'too easy' | 'just right' | 'too hard';

/** Whose surroundings the screen shows: the local hero, or whoever is still standing once they are gone. */
export function watched(players: PlayerSnap[], localId: number, guestId = 0): PlayerSnap | undefined {
  const mine = players.find((p) => p.id === localId);
  if (mine && mine.status !== 'dead') return mine;
  const guest = players.find((p) => p.id === guestId);
  if (guest && guest.status !== 'dead') return guest;
  return players.find((p) => p.status === 'alive') ?? mine ?? players[0];
}

/** How far from Vesper an enemy can be and still be dived on. */
const DIVE_REACH = 240;

/** Only a boss lives long enough for its bleeds to be worth counting, and only to a hero who causes them. */
export const countsBleeds = (build: readonly string[], e: EnemySnap): boolean =>
  e.bleeds > 0 && e.action !== 'hidden' && build.includes('bat.rend.1') && STAGES.some((s) => s.boss === e.kind);

/** Exsanguinate pays best on a full set of bleeds: true when this hero could dive on this boss now and cash them in. */
export function canCashIn(p: PlayerSnap, build: readonly string[], e: EnemySnap): boolean {
  return countsBleeds(build, e) && e.bleeds >= MAX_BLEEDS && p.status === 'alive' && p.secondaryCd <= 0 &&
    (e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= DIVE_REACH ** 2 && build.includes('bat.rend.4');
}

/* ---------- Net ---------- */

/** What to draw this frame: interpolated remotes, predicted local player. Reused between frames; do not retain. */
export interface RenderFrame {
  snapshot: Snapshot;
  localId: number;
  /** The second player at this computer, 0 without one. */
  guestId: number;
  /** Everybody the picture has to hold: whoever plays here, and all friends when the host keeps them together. */
  crew: readonly number[];
}

export type ConnectionStatus = 'idle' | 'connecting' | 'online' | 'reconnecting' | 'closed';

export interface NetClient {
  /** Runs the sim in a Web Worker. No server needed. */
  startSolo(name: string, profile: Profile): Promise<void>;
  /** `room` null creates a new room. */
  joinOnline(name: string, room: string | null, profile: Profile): Promise<void>;
  leave(): void;
  send(message: ClientMessage): void;
  /** Call once per animation frame with fresh input. Sends at TICK_RATE and advances prediction. */
  update(input: PlayerInput, nowMs: number, guest?: PlayerInput | null): void;
  /** The second player at this computer, 0 without one. Added from the lobby only. */
  readonly guestId: number;
  addGuest(name: string, profile: Profile): void;
  dropGuest(): void;
  sendGuest(message: Exclude<ClientMessage, { type: 'couch' }>): void;
  onGuest(listener: (message: CouchMessage) => void): () => void;
  /** Null until in a run. */
  frame(nowMs: number): RenderFrame | null;
  /** Events whose moment has arrived on the interpolated timeline. Drained by the call. */
  takeEvents(): GameEvent[];
  onMessage(listener: (message: Exclude<ServerMessage, { type: 'snapshot' }>) => void): () => void;
  onStatus(listener: (status: ConnectionStatus) => void): () => void;
  readonly status: ConnectionStatus;
  /** `quietMs`: how long an online run has gone without news of the world, so everything but the local player stands still. */
  readonly stats: { pingMs: number; kbps: number; snapshotHz: number; quietMs: number };
}

/* ---------- Input ---------- */

/** Between CSS pixels and world units on the ground. The returned object may be reused by the next call. */
export type ToWorld = (sx: number, sy: number) => { x: number; y: number };
export type ToScreen = (x: number, y: number) => { x: number; y: number };
export type InputDevice = 'kbm' | 'gamepad' | 'touch';

/** Touch buttons belong to the HUD: any element with `data-touch="dash|secondary|ultimate|ping"` works as one. */
export interface InputSource {
  /** `origin` is the local player, whom gamepad and touch aim around. */
  sample(toWorld: ToWorld, origin: { x: number; y: number }, toScreen: ToScreen): PlayerInput;
  /** False while a menu is open: returns neutral input. */
  enabled: boolean;
  readonly device: InputDevice;
  /** True while the player is pointing at things themselves: a mouse that moves or clicks, a tilted right stick, a dragged thumb. */
  readonly aiming: boolean;
  /** Non-gameplay buttons: 'pause' | 'build' | 'ping' | 'card1' | 'card2' | 'card3' | 'reroll' | menu navigation. */
  onAction(listener: (action: InputAction, guest: boolean) => void): () => void;
  rumble(strength: number, ms: number): void;
  dispose(): void;
  /** Hands the next controller to press a button, or the arrow keys on Enter, to a second player. */
  awaitGuest(joined: (how: GuestDevice) => void): void;
  /** Stops waiting, and gives any claimed controls back. */
  dropGuest(): void;
  readonly guest: GuestInput | null;
}

export type GuestDevice = 'pad' | 'keys';
export interface GuestInput {
  readonly device: GuestDevice;
  readonly aiming: boolean;
  /** Neutral while a menu is open. The returned object is reused. */
  sample(origin: { x: number; y: number }): PlayerInput;
  rumble(strength: number, ms: number): void;
}
export type InputAction =
  | 'pause' | 'build' | 'ping' | 'card1' | 'card2' | 'card3' | 'reroll'
  | 'nav-up' | 'nav-down' | 'nav-left' | 'nav-right' | 'nav-accept' | 'nav-back';

/* ---------- Render ---------- */

export interface GameRenderer {
  /** Builds meshes. `onProgress` is 0..1. */
  init(canvas: HTMLCanvasElement, settings: Settings, onProgress: (p: number) => void): Promise<void>;
  loadLevel(level: LevelData): void;
  /** Who plays what. `build` decides which cues their enemies wear. */
  setPlayers(players: Array<{ id: number; classId: ClassId; name: string; build?: readonly string[] }>): void;
  handleEvents(events: GameEvent[], localId: number): void;
  render(frame: RenderFrame, dt: number): void;
  /** Animated backdrop for title and lobby screens. */
  renderMenu(dt: number, scene: 'title' | 'lobby'): void;
  toWorld(sx: number, sy: number): { x: number; y: number };
  toScreen(x: number, y: number): { x: number; y: number };
  applySettings(settings: Settings): void;
  resize(): void;
  /** Portrait for the UI, rendered from the in-game model. */
  portrait(classId: ClassId, size: number): HTMLCanvasElement;
  /** Square card/node/ability icon. `id` = node id, mutation id, `<class>.primary|secondary|dash|ultimate`, or meta id. */
  icon(id: string, size: number): HTMLCanvasElement;
  readonly stats: { fps: number; frameMs: number; drawCalls: number; quality: 'low' | 'medium' | 'high' };
}

/* ---------- Audio ---------- */

export type MusicScene = 'title' | 'lobby' | 'farm' | 'wood' | 'crater' | 'boss' | 'victory' | 'defeat' | 'none';
export type UiSound = 'hover' | 'click' | 'back' | 'ready' | 'start' | 'card' | 'card-epic' | 'buy' | 'error';

export interface AudioEngine {
  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock(): Promise<void>;
  setScene(scene: MusicScene, stage?: number): void;
  /** 0..1, smoothed internally. Call every frame. */
  setIntensity(level: number): void;
  handleEvents(events: GameEvent[], localId: number, listener: { x: number; y: number }): void;
  ui(sound: UiSound): void;
  /** Duck and low-pass while paused, drafting or downed. */
  setMuffled(muffled: boolean): void;
  /** Who plays what, so casts and hits sound like their class. Call when the roster changes. */
  setPlayers(players: ReadonlyArray<{ id: number; classId: ClassId }>): void;
  /** Local player's hp / maxHp, 0..1. Drives the low-health heartbeat. Call every frame. */
  setHealth(fraction: number): void;
  applySettings(settings: Settings): void;
}

/* ---------- UI ---------- */

export interface UiActions {
  /** `couch` goes straight on to asking for a second player. */
  startSolo(name: string, couch?: boolean): void;
  createRoom(name: string): void;
  joinRoom(name: string, code: string): void;
  leave(): void;
  /** `from` is the player at this computer it comes from; the host unless told otherwise. */
  send(message: Exclude<ClientMessage, { type: 'couch' }>, from?: number): void;
  changeSettings(settings: Settings): void;
  sound(sound: UiSound): void;
  /** The player's own verdict on the run they just finished. */
  rate(verdict: Verdict): void;
  /** Second player at this computer: ask for one, or stop asking or playing. */
  guest(wanted: boolean): void;
  /** What they are called. Their progress is kept under it, so it is settled before they join. */
  nameGuest(name: string): void;
}

export type GuestState = 'none' | 'waiting' | GuestDevice;

export interface GameUi {
  mount(root: HTMLElement, actions: UiActions, renderer: Pick<GameRenderer, 'portrait' | 'icon'>): void;
  setLoading(progress: number): void;
  /** `joinCode` comes from the URL (?room=ABCD). */
  showTitle(joinCode: string | null): void;
  setRoom(room: RoomState | null, localId: number): void;
  setProfile(profile: Profile): void;
  setSettings(settings: Settings): void;
  setStatus(status: ConnectionStatus): void;
  /** `playerId` is whoever the cards are for. */
  setDraft(draft: Draft | null, playerId?: number): void;
  setGuest(state: GuestState, id: number, name?: string, profile?: Profile): void;
  showError(message: string): void;
  /** Every frame during a run. Must not touch the DOM unless a value changed. */
  update(frame: RenderFrame, perf: { fps: number; pingMs: number; drawCalls: number; kbps: number }): void;
  handleEvents(events: GameEvent[], localId: number): void;
  handleAction(action: InputAction, guest?: boolean): void;
  /** Every frame of a fight in which a controller is what was used last. Sticks and attacks are not actions. */
  holdsPad(): void;
  /** True when gameplay input should be blocked. */
  readonly capturesInput: boolean;
}
