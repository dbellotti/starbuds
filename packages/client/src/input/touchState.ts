import type { PlayerInput } from '@starbuds/shared';

export type TouchButton = 'dash' | 'secondary' | 'ultimate';

/** CSS pixels: about a millimetre is noise, and a thumb travels about a centimetre without leaving its base. */
const MOVE_DEAD = 7;
const MOVE_FULL = 30;
export const STICK_RADIUS = 52;
const AIM_DEAD = 16;
const AIM_FULL = 72;
/** World units: how far ahead of the hero the aim sits. */
const AIM_NEAR = 60;
const AIM_FAR = 250;
/** A released skill is held this long, so that its aim is sure to be in an input that gets sent. */
const RELEASE_MS = 110;

interface Finger {
  role: 'move' | 'aim' | TouchButton;
  /** Where the stick is centred. Follows a thumb that wanders off. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Left the dead zone at least once: coming back means "never mind". */
  dragged: boolean;
}

export interface StickView {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * What the thumbs are doing. No DOM in here.
 * Left thumb moves. Right thumb: dash acts at once; a skill acts on release, at the nearest enemy when tapped or
 * where it was dragged to. The free space on the right is an aim stick for people who would rather do it themselves.
 */
export class TouchState {
  private readonly fingers = new Map<number, Finger>();
  private dashTapped = false;
  private released: { button: 'secondary' | 'ultimate'; dir: { x: number; y: number; reach: number } | null; until: number } | null = null;
  private faceX = 1;
  private faceY = 0;

  /** Returns false when that thumb already has a job. */
  down(id: number, role: Finger['role'], x: number, y: number): boolean {
    for (const f of this.fingers.values()) if (f.role === role) return false;
    this.fingers.set(id, { role, x, y, dx: 0, dy: 0, dragged: false });
    if (role === 'dash') this.dashTapped = true;
    return true;
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    f.dx = x - f.x;
    f.dy = y - f.y;
    const len = Math.hypot(f.dx, f.dy);
    if (len > AIM_DEAD) f.dragged = true;
    if (f.role !== 'move' || len <= STICK_RADIUS) return;
    f.dx *= STICK_RADIUS / len;
    f.dy *= STICK_RADIUS / len;
    f.x = x - f.dx;
    f.y = y - f.dy;
  }

  up(id: number, now: number): void {
    const f = this.fingers.get(id);
    this.fingers.delete(id);
    if (!f || (f.role !== 'secondary' && f.role !== 'ultimate')) return;
    const dir = aimOf(f);
    if (f.dragged && !dir) return;
    this.released = { button: f.role, dir, until: now + RELEASE_MS };
  }

  /** The system took the finger away, for a call or a gesture. Nothing was meant by it. */
  cancel(id: number): void {
    this.fingers.delete(id);
  }

  clear(): void {
    this.fingers.clear();
    this.dashTapped = false;
    this.released = null;
  }

  /** Pointing by hand right now, so nothing else may move the aim. */
  aiming(now: number): boolean {
    return (this.released !== null && this.released.dir !== null && now < this.released.until) || this.aimStick() !== null;
  }

  sample(input: PlayerInput, origin: { x: number; y: number }, now: number): void {
    if (this.released && now >= this.released.until) this.released = null;
    input.mx = input.my = 0;
    const walk = this.finger('move');
    if (walk) {
      const len = Math.hypot(walk.dx, walk.dy);
      if (len > MOVE_DEAD) {
        const k = Math.min(1, (len - MOVE_DEAD) / (MOVE_FULL - MOVE_DEAD)) / len;
        input.mx = walk.dx * k;
        input.my = walk.dy * k;
        this.faceX = walk.dx / len;
        this.faceY = walk.dy / len;
      }
    }
    const { released } = this;
    const stick = this.aimStick();
    input.primary = stick !== null;
    input.secondary = released?.button === 'secondary';
    input.ultimate = released?.button === 'ultimate';
    input.dash = this.dashTapped || this.finger('dash') !== null;
    this.dashTapped = false;
    const dir = released?.dir ?? stick;
    if (dir) {
      this.faceX = dir.x;
      this.faceY = dir.y;
    }
    const reach = dir?.reach ?? 160;
    input.ax = origin.x + this.faceX * reach;
    input.ay = origin.y + this.faceY * reach;
  }

  /** Where a dragged skill would land if let go now, relative to the hero in world units. */
  preview(): { x: number; y: number } | null {
    const f = this.finger('secondary') ?? this.finger('ultimate');
    const dir = f && aimOf(f);
    return dir ? { x: dir.x * dir.reach, y: dir.y * dir.reach } : null;
  }

  stick(role: 'move' | 'aim'): StickView | null {
    return this.finger(role);
  }

  private aimStick(): { x: number; y: number; reach: number } | null {
    const f = this.finger('aim');
    return f && aimOf(f);
  }

  private finger(role: Finger['role']): Finger | null {
    for (const f of this.fingers.values()) if (f.role === role) return f;
    return null;
  }
}

function aimOf(f: Finger): { x: number; y: number; reach: number } | null {
  const len = Math.hypot(f.dx, f.dy);
  if (len <= AIM_DEAD) return null;
  const tilt = Math.min(1, (len - AIM_DEAD) / (AIM_FULL - AIM_DEAD));
  return { x: f.dx / len, y: f.dy / len, reach: AIM_NEAR + (AIM_FAR - AIM_NEAR) * tilt };
}
