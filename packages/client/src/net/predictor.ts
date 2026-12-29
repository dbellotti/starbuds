import {
  CLASSES, DASH_SPEED, DASH_TIME, PLAYER_RADIUS, TICK_DT, circleBlocked, stepMovement, tether, type ClassId, type LevelData, type MoveState, type PlayerAction,
  type PlayerInput, type PlayerSnap
} from '@starbuds/shared';

/** Must match RUSH_TIME in sim/players/frog.ts (checked by a test). */
export const RUSH_TIME = 0.4;
/** Must match batSecondary in sim/players/bat.ts (checked by a test). */
export const DIVE_RANGE = 240;
/** Quantisation noise in snapshots, world units. */
const NOISE = 0.08;
/** Beyond this the server moved us on purpose (a dive, a new stage): jump, do not glide. */
const TELEPORT = 110;
const HISTORY = 90;
const COMBO_IDLE_TICKS = 30;

interface Spot { x: number; y: number }
interface Entry {
  seq: number;
  input: PlayerInput;
  /** Null for inputs sent before the first snapshot: still to be replayed, with nothing to compare. */
  after: Body | null;
  /** Where the others on a shared screen were taken to be, so that a replay is held back by the same edge. */
  mates: Spot[];
}
interface Body extends MoveState {
  charges: number;
  dashCd: number;
  /** Began on this tick. */
  dashed: boolean;
  rush: boolean;
}

export interface PredictedCast {
  ability: PlayerAction;
  combo: number;
}

const fast = (vx: number, vy: number): boolean => Math.hypot(vx, vy) > DASH_SPEED * 0.85;

/**
 * Runs the local player ahead of the server with the same movement code, and quietly folds in corrections.
 * Also predicts the start of abilities so that pressing a button always answers on the next frame.
 */
export class Predictor {
  /** Distance between prediction and truth at the last acknowledged input, and the worst seen. */
  readonly error = { last: 0, worst: 0, sum: 0, count: 0, over2: 0 };
  private cur: Body | null = null;
  private prevX = 0;
  private prevY = 0;
  private offX = 0;
  private offY = 0;
  private history: Entry[] = [];
  private server: PlayerSnap | null = null;
  private frozen = false;
  private action: PlayerAction = 'none';
  private actionSeq = -1;
  private secondarySeq = -1;
  private ultimateSeq = -1;
  private lastPrimarySeq = -1000;
  private readonly unconfirmed = new Map<PlayerAction, number>();
  private lastInput: PlayerInput | null = null;
  private dashCooldown: number;
  /** Whoever shares this screen holds the hero back; see couch.ts. Set before every `step`. */
  mates: Spot[] = [];
  private lateFor = -1;
  private late = false;

  constructor(private classId: ClassId = 'hen') {
    this.dashCooldown = this.baseDash();
  }

  /** Where the hero is right now, ahead of the server. */
  get position(): Spot | null {
    return this.cur;
  }

  setClass(classId: ClassId): void {
    if (classId === this.classId) return;
    this.classId = classId;
    this.dashCooldown = this.baseDash();
  }

  private baseDash(): number {
    return CLASSES[this.classId].dash.cooldown;
  }

  reset(): void {
    this.cur = null;
    this.history = [];
    this.server = null;
    this.offX = 0;
    this.offY = 0;
    this.actionSeq = -1;
    this.secondarySeq = -1;
    this.ultimateSeq = -1;
    this.lastPrimarySeq = -1000;
    this.unconfirmed.clear();
    this.lastInput = null;
    this.mates = [];
  }

  /** Advance one tick with an input that has just been sent. Returns abilities that begin right now. */
  step(level: LevelData | null, input: PlayerInput): PredictedCast[] {
    const { cur, server } = this;
    const before = this.lastInput;
    this.lastInput = input;
    if (!level || !cur || !server) {
      this.remember(input, null);
      return [];
    }
    this.prevX = cur.x;
    this.prevY = cur.y;
    const casts: PredictedCast[] = [];
    if (server.status === 'alive' && !this.frozen) {
      const wasRushing = cur.rush;
      const aim = Math.atan2(input.ay - cur.y, input.ax - cur.x);
      if (this.advance(level, cur, input, server.moveSpeed)) this.begin(casts, 'dash', input.seq);
      if (!wasRushing && !cur.rush) this.predictCasts(level, casts, cur, input, before, aim, server);
    }
    this.remember(input, { ...cur });
    return casts;
  }

  private remember(input: PlayerInput, after: Body | null): void {
    this.history.push({ seq: input.seq, input, after, mates: this.mates.map((m) => ({ x: m.x, y: m.y })) });
    if (this.history.length > HISTORY) this.history.shift();
  }

  private predictCasts(
    level: LevelData, casts: PredictedCast[], cur: Body, input: PlayerInput, before: PlayerInput | null, aim: number, server: PlayerSnap
  ): void {
    const { seq } = input;
    if (input.ultimate && !before?.ultimate && server.ult >= 1 && this.ultimateSeq <= server.ack) {
      this.ultimateSeq = seq;
      this.begin(casts, 'ultimate', seq);
    }
    const cd = server.secondaryCd - (seq - server.ack) * TICK_DT;
    const ready = cd < -0.002 || (cd <= 0.002 && (server.secondaryCd === 0 || !this.runsLate(server.secondaryCdMax)));
    const waiting = seq - (this.unconfirmed.get('secondary') ?? -99) < 30;
    if (input.secondary && ready && !waiting && this.secondarySeq <= server.ack && (this.classId !== 'frog' || cur.dashT <= 0)) {
      this.secondarySeq = seq;
      this.begin(casts, 'secondary', seq);
      this.secondaryMotion(level, cur, input, aim);
      if (this.classId === 'bat') {
        // Arrive, do not slide there.
        this.prevX = cur.x;
        this.prevY = cur.y;
      }
    }
    // Only the first swing after a pause: the cadence of held fire depends on upgrades and is left to the server.
    if (input.primary && !cur.rush) {
      const idle = Math.max(COMBO_IDLE_TICKS, Math.ceil(CLASSES[this.classId].primary.cooldown / TICK_DT));
      if (seq - this.lastPrimarySeq > idle && !before?.primary) {
        this.begin(casts, 'primary', seq);
        this.lastPrimarySeq = seq;
      }
    }
  }

  /**
   * The sim subtracts a tick at a time, so a cooldown that is a whole number of ticks may end one tick late through
   * rounding. A charge predicted one tick off is a visible correction, so find out by doing the same sum.
   */
  private runsLate(cooldown: number): boolean {
    if (this.lateFor === cooldown) return this.late;
    let left = cooldown;
    for (let i = Math.round(cooldown / TICK_DT); i > 0; i -= 1) left -= TICK_DT;
    this.lateFor = cooldown;
    this.late = left > 0;
    return this.late;
  }

  /** Bullrush and Phase Dive move the hero themselves. Mirrors frogSecondary and batSecondary. */
  private secondaryMotion(level: LevelData, b: Body, input: PlayerInput, aim: number): void {
    if (this.classId === 'frog') {
      b.rush = true;
      b.dashT = RUSH_TIME;
      b.dashX = Math.cos(aim);
      b.dashY = Math.sin(aim);
    } else if (this.classId === 'bat') {
      const { x, y } = b;
      const d = Math.hypot(input.ax - x, input.ay - y);
      const reach = d > DIVE_RANGE ? DIVE_RANGE / d : 1;
      for (let k = 1; k > 0.01; k -= 0.05) {
        const tx = x + (input.ax - x) * reach * k;
        const ty = y + (input.ay - y) * reach * k;
        if (circleBlocked(level, tx, ty, PLAYER_RADIUS)) continue;
        b.x = tx;
        b.y = ty;
        for (const mate of this.mates) tether(level, b, { x, y }, mate);
        break;
      }
    }
  }

  private begin(casts: PredictedCast[], ability: PlayerAction, seq: number): void {
    casts.push({ ability, combo: 0 });
    this.unconfirmed.set(ability, seq);
    if (ability === 'primary' && this.actionAt(seq) !== 'none') return;
    this.action = ability;
    this.actionSeq = seq;
  }

  private actionAt(seq: number): PlayerAction {
    if (this.server && this.actionSeq > this.server.ack && seq - this.actionSeq < 8) return this.action;
    return this.server?.action ?? 'none';
  }

  /** True if this server event repeats a cast that was already shown. */
  confirms(ability: PlayerAction): boolean {
    if (ability === 'primary' && this.server) this.lastPrimarySeq = Math.max(this.lastPrimarySeq, this.server.ack);
    const at = this.unconfirmed.get(ability);
    if (at === undefined) return false;
    this.unconfirmed.delete(ability);
    return (this.lastInput?.seq ?? at) - at < 30;
  }

  /** Mirrors `move` in sim/players.ts. */
  private rechargeDash(b: Body): void {
    if (b.charges >= (this.server?.dashMax ?? 1)) return;
    if (b.dashCd <= 0) b.dashCd = this.dashCooldown;
    b.dashCd -= TICK_DT;
    if (b.dashCd <= 1e-3) {
      b.dashCd = 0;
      b.charges += 1;
    }
  }

  private advance(level: LevelData, b: Body, input: PlayerInput, moveSpeed: number): boolean {
    this.rechargeDash(b);
    const { x, y } = b;
    const started = stepMovement(level, b, input, moveSpeed, b.charges > 0);
    for (const mate of this.mates) tether(level, b, { x, y }, mate);
    b.dashed = started;
    if (started) b.charges -= 1;
    if (b.rush) {
      const stuck = Math.hypot(b.x - x, b.y - y) < DASH_SPEED * TICK_DT * 0.45;
      if (stuck || b.dashT <= 0) {
        b.rush = false;
        b.dashT = 0;
      }
    }
    return started;
  }

  /** Newest authoritative state. */
  correct(level: LevelData, snap: PlayerSnap, paused: boolean): void {
    // Upgrades change the cooldown; the first value seen after a dash is at most a tick or two into it.
    if (snap.dashCd > (this.server?.dashCd ?? 0)) this.dashCooldown = Math.max(snap.dashCd + TICK_DT, this.baseDash() / 4);
    this.server = snap;
    this.frozen = paused;
    let at = 0;
    while (at < this.history.length && this.history[at].seq < snap.ack) at += 1;
    // The acknowledged entry stays: a starved server repeats an input and acknowledges it twice.
    this.history.splice(0, at);
    const acked = this.history[0]?.seq === snap.ack ? this.history[0] : null;
    const match = acked?.after ?? null;

    const old = this.cur;
    if (snap.status !== 'alive') {
      this.cur = this.bodyFrom(snap, match);
      this.prevX = snap.x;
      this.prevY = snap.y;
      this.offX = 0;
      this.offY = 0;
      return;
    }
    const miss = match ? Math.hypot(match.x - snap.x, match.y - snap.y) : Infinity;
    if (match) this.measure(miss);
    if (old && match && miss < NOISE && Math.hypot(match.vx - snap.vx, match.vy - snap.vy) < 2) {
      // Position agrees; bring only the dash clock up to date.
      old.charges = snap.dashCharges;
      old.dashCd = snap.dashCd;
      for (let i = 1; i < this.history.length; i += 1) {
        this.rechargeDash(old);
        if (this.history[i].after?.dashed) old.charges -= 1;
      }
      return;
    }
    const body = this.bodyFrom(snap, match);
    let { x, y } = body;
    if (acked) acked.after = { ...body };
    const { mates } = this;
    for (let i = acked ? 1 : 0; i < this.history.length; i += 1) {
      const entry = this.history[i];
      this.mates = entry.mates;
      x = body.x;
      y = body.y;
      if (!paused) this.advance(level, body, entry.input, snap.moveSpeed);
      if (entry.seq === this.secondarySeq) {
        const aim = Math.atan2(entry.input.ay - y, entry.input.ax - x);
        this.secondaryMotion(level, body, entry.input, aim);
        if (this.classId === 'bat') {
          x = body.x;
          y = body.y;
        }
      }
      entry.after = { ...body };
    }
    this.mates = mates;
    this.cur = body;
    this.prevX = x;
    this.prevY = y;
    if (!old) return;
    this.offX += old.x - body.x;
    this.offY += old.y - body.y;
    // A dive or charge the server began on its own (an echo, a late input) is a jump too, however short.
    const ability = miss > 15 && snap.action === 'secondary' && (this.classId === 'bat' || this.classId === 'frog');
    if (ability || Math.hypot(this.offX, this.offY) > TELEPORT) {
      this.offX = 0;
      this.offY = 0;
    }
  }

  private bodyFrom(snap: PlayerSnap, match: Body | null): Body {
    const body: Body = {
      x: snap.x, y: snap.y, vx: snap.vx, vy: snap.vy, dashT: match?.dashT ?? 0, dashX: match?.dashX ?? 0,
      dashY: match?.dashY ?? 0, dashHeld: match?.dashHeld ?? false, rush: match?.rush ?? false,
      charges: snap.dashCharges, dashCd: snap.dashCd, dashed: false
    };
    const serverFast = fast(snap.vx, snap.vy);
    const mineFast = match !== null && fast(match.vx, match.vy);
    if (serverFast && !mineFast) {
      // The server started a dash we did not foresee.
      const speed = Math.hypot(snap.vx, snap.vy);
      body.rush = snap.action === 'secondary';
      body.dashT = Math.max(0, (body.rush ? RUSH_TIME : DASH_TIME) - snap.actionT);
      body.dashX = snap.vx / speed;
      body.dashY = snap.vy / speed;
    } else if (!serverFast && mineFast) {
      body.dashT = 0;
      body.rush = false;
    }
    return body;
  }

  private measure(miss: number): void {
    const e = this.error;
    e.last = miss;
    e.worst = Math.max(e.worst, miss);
    e.sum += miss;
    e.count += 1;
    if (miss > 2) e.over2 += 1;
  }

  /** Lets the visual correction fade. Call once per rendered frame. */
  settle(dtMs: number): void {
    const k = Math.exp(-dtMs / 70);
    this.offX = Math.abs(this.offX) < 0.02 ? 0 : this.offX * k;
    this.offY = Math.abs(this.offY) < 0.02 ? 0 : this.offY * k;
  }

  /** Writes the predicted view of the local player over `out`. `alpha`: progress through the current tick. */
  apply(out: PlayerSnap, alpha: number, seq: number, aimX: number, aimY: number): void {
    const { cur, server } = this;
    if (!cur || !server) return;
    if (server.status !== 'alive') return;
    out.x = this.prevX + (cur.x - this.prevX) * alpha + this.offX;
    out.y = this.prevY + (cur.y - this.prevY) * alpha + this.offY;
    if (this.frozen) return;
    out.vx = cur.vx;
    out.vy = cur.vy;
    out.aim = Math.atan2(aimY - out.y, aimX - out.x);
    out.dashCharges = Math.max(0, Math.min(server.dashMax, cur.charges));
    const ahead = Math.max(0, seq - server.ack - 1 + alpha) * TICK_DT;
    out.secondaryCd = this.secondarySeq > server.ack
      ? Math.max(0, server.secondaryCdMax - (seq - this.secondarySeq) * TICK_DT)
      : Math.max(0, server.secondaryCd - ahead);
    if (this.ultimateSeq > server.ack) out.ult = 0;
    if (this.actionSeq > server.ack) {
      out.action = this.action;
      out.actionT = Math.max(0, seq - this.actionSeq + alpha) * TICK_DT;
    } else out.actionT = server.actionT + ahead;
  }
}
