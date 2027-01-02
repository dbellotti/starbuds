import * as THREE from 'three';

import {
  CLASS_COLORS, CLASS_IDS, CLASSES, ENEMIES, HOSTILE_COLOR, MAX_BLEEDS, MAX_ENEMIES,
  type AffixId, type ClassId, type EnemyKind, type EnemySnap, type GameEvent, type PlayerAction, type PlayerSnap
} from '@starbuds/shared';

import { FOE_ANIMATORS } from './anim-foes';
import { HERO_ANIMATORS } from './anim-heroes';
import { BoneTexture, createCreatureMaterial, type Lighting, RigBatch } from './batch';
import { drawIcon } from './icons';
import { type Rig, Sculpt } from './kit';
import { FOE_BUILDERS, HERO_BUILDERS } from './models';
import { type Animator, clamp01, Motion, smooth, wrapAngle } from './motion';
import { Bars, Debris, Gems, Shadows, Wounds } from './overlays';
import { renderPortraits } from './portrait';
import { canCashIn, countsBleeds, type RenderFrame } from '../../contracts';

export type CreatureQuality = 'low' | 'medium' | 'high';

interface Cast {
  batch: RigBatch;
  animate: Animator;
  /** Fewer facets, no crown or cracks. Drawn for plain regulars when `coarse` is on. */
  light?: Cast;
}

/** How hard a creature plays to the camera: head pitch towards it, extra head yaw in profile, head size. */
interface Face {
  tilt: number;
  turn: number;
  size: number;
}
const FACES: Record<ClassId | EnemyKind, Face> = {
  hen: { tilt: 0.3, turn: 0.55, size: 1.1 }, frog: { tilt: 0.34, turn: 0.5, size: 1.08 },
  bat: { tilt: 0.36, turn: 0.55, size: 1.14 }, snake: { tilt: 0.5, turn: 0.6, size: 1.02 },
  crow: { tilt: 0.4, turn: 0.5, size: 1.4 }, fox: { tilt: 0.5, turn: 0.5, size: 1.4 }, weasel: { tilt: 0.5, turn: 0.5, size: 1.4 },
  skunk: { tilt: 0.5, turn: 0.5, size: 1.4 }, hawk: { tilt: 0.4, turn: 0.4, size: 1.35 }, raccoon: { tilt: 0.36, turn: 0.5, size: 1.2 },
  owl: { tilt: 0.3, turn: 0.7, size: 1.08 }, boar: { tilt: 0.42, turn: 0.4, size: 1.12 }, moth: { tilt: 0.3, turn: 0.4, size: 1.3 },
  husk: { tilt: 0.42, turn: 0.6, size: 1.06 }, howler: { tilt: 0.3, turn: 0.35, size: 1.06 },
  harvester: { tilt: 0, turn: 0, size: 1 }, heart: { tilt: 0, turn: 0, size: 1 }
};
/** Models lean this far back from a camera that looks down on them, per unit of height. */
const LEAN = 0.36;
const SQUAT = 0.93;
/** Medium quality swaps to light models above the first count and back below the second. */
const CROWD_ON = 60;
const CROWD_OFF = 42;
/** Hands the thread back so the page can paint; unlike rAF this keeps going in a background tab. */
const pause = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });

const BOSSES = new Set<EnemyKind>(['howler', 'harvester', 'heart']);
/** Shadow half length and half width, as multiples of the sim radius. */
const FOOTPRINT: Partial<Record<EnemyKind, readonly [number, number]>> = {
  crow: [1.1, 1.1], fox: [1.7, 0.95], skunk: [1.7, 1.1], weasel: [1.8, 0.8], hawk: [1.2, 2.1], boar: [1.5, 1],
  moth: [1, 1.7], howler: [1.6, 0.9], harvester: [1.35, 1.3], heart: [1.25, 1.25]
};
const AFFIX_COLORS: Record<AffixId, THREE.Color> = {
  blink: new THREE.Color(0xc58bff), warded: new THREE.Color(0x7fc8ff), volatile: new THREE.Color(0xff6a3c),
  splitting: new THREE.Color(0xff7fc0), leech: new THREE.Color(0xd81f3a), storm: new THREE.Color(0xfff07a)
};
const HOSTILE = new THREE.Color(HOSTILE_COLOR);
const FROST = new THREE.Color(0x8fd2ff);
const OUCH = new THREE.Color(0xff2a3c);
const HOLD_EVERY = 0.3;
/** Further than any knockback carries a body in one hold: it blinked or was moved. */
const MAX_SLIP = 24;
const BLOOD = new THREE.Color(0xa01228);
const WARD = new THREE.Color(0xb9d6ff);
const WHITE = new THREE.Color(0xffffff);
const STARS = new THREE.Color(0xffd95a);
const HERO_COLORS = Object.fromEntries(CLASS_IDS.map((id) => [id, new THREE.Color(CLASS_COLORS[id])])) as Record<ClassId, THREE.Color>;
const HERO_GEM_HEIGHT: Record<ClassId, number> = { hen: 52, frog: 43, bat: 49, snake: 51 };
const DEBRIS_CAPACITY: Record<CreatureQuality, number> = { low: 260, medium: 520, high: 900 };
/** Seconds each hero animation needs to resolve. */
const FOLLOW_THROUGH: Record<PlayerAction, number> = { none: 0, primary: 0.46, secondary: 0.62, ultimate: 1.7, dash: 0.3 };
const scratch = new THREE.Vector3();
const debrisColor = new THREE.Color();

/** Draws every hero and enemy. World integrates `group`; call `update` once per frame before rendering. */
export class Creatures {
  readonly group = new THREE.Group();
  readonly lighting: Lighting = {
    sky: new THREE.Color(0.4, 0.42, 0.62),
    ground: new THREE.Color(0.24, 0.17, 0.19),
    key: new THREE.Color(1.24, 1.05, 0.84),
    keyDirection: new THREE.Vector3(-0.5, 0.75, 0.55).normalize()
  };
  /** Milliseconds spent in the last `update`, and instances drawn. For the debug overlay. */
  readonly stats = { ms: 0, drawn: 0 };

  private readonly bones = new BoneTexture();
  private readonly time = { value: 0 };
  private readonly lean = { value: new THREE.Vector2() };
  private readonly material = createCreatureMaterial(this.bones, this.lighting, this.time, this.lean);
  private readonly heroes = {} as Record<ClassId, Cast>;
  private readonly foes = {} as Record<EnemyKind, Cast>;
  private readonly casts: Cast[] = [];
  /** Models still to be built, one step each. */
  private readonly pending: Array<() => void> = [];
  private coarse = false;
  private regulars = 0;
  /** Where the camera sits around the vertical axis, and how much of the top-down cheats to apply. */
  private cameraYaw = 0;
  private cheat = 0;
  private readonly shadows = new Shadows(MAX_ENEMIES * 2 + 32);
  private readonly gems = new Gems(MAX_ENEMIES * 2 + 32, this.lighting);
  private readonly bars = new Bars(MAX_ENEMIES);
  private readonly wounds = new Wounds(8);
  /** Somebody has Arterial, so five bleeds mean more damage from everyone. */
  private arterial = false;
  /** Heroes at this screen, whose skills decide whether bleeds are counted. */
  private readonly owners: Array<{ p: PlayerSnap; build: readonly string[] }> = [];
  private debris: Debris;
  private readonly players = new Map<number, Motion>();
  private readonly enemies = new Map<number, Motion>();
  private readonly pool: Motion[] = [];
  private stamp = 0;
  private portraits: Record<ClassId, HTMLCanvasElement> | null = null;
  private readonly frustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();

  constructor(private quality: CreatureQuality) {
    this.group.name = 'creatures';
    for (const id of CLASS_IDS) {
      this.pending.push(() => {
        const rig = HERO_BUILDERS[id]();
        this.heroes[id] = this.register(new RigBatch(rig, this.material, this.bones, 8), HERO_ANIMATORS[id](rig));
      });
    }
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const boss = BOSSES.has(kind);
      this.pending.push(() => {
        const rig = FOE_BUILDERS[kind]();
        this.foes[kind] = this.register(new RigBatch(rig, this.material, this.bones, boss ? 6 : MAX_ENEMIES), FOE_ANIMATORS[kind](rig));
      });
      if (boss) continue;
      this.pending.push(() => {
        const rig = Sculpt.light(FOE_BUILDERS[kind]);
        this.foes[kind].light = this.register(new RigBatch(rig, this.material, this.bones, MAX_ENEMIES), FOE_ANIMATORS[kind](rig));
      });
    }
    this.debris = new Debris(DEBRIS_CAPACITY[quality], this.lighting);
    this.group.add(this.shadows.mesh, this.debris.mesh, this.gems.mesh, this.bars.mesh, this.wounds.mesh);
  }

  /**
   * Builds every model and the portraits, handing the thread back between each. Await it behind the loading screen;
   * anything not built yet when it is first needed is built on the spot. `onProgress` runs 0..1.
   */
  async warmup(onProgress?: (p: number) => void): Promise<void> {
    const total = this.pending.length + CLASS_IDS.length + 1;
    let done = 0;
    const tick = async () => {
      onProgress?.(Math.min(1, ++done / total));
      await pause();
    };
    while (this.pending.length > 0) {
      this.pending.shift()?.();
      await tick();
    }
    if (!this.portraits) {
      const work = renderPortraits(this.heroRigs());
      for (;;) {
        const step = work.next();
        if (step.done) {
          this.portraits = step.value;
          break;
        }
        await tick();
      }
    }
    onProgress?.(1);
  }

  update(frame: RenderFrame, classOf: (id: number) => ClassId, dt: number, camera: THREE.Camera, builds?: ReadonlyMap<number, readonly string[]>): void {
    this.finishModels();
    const started = performance.now();
    const step = Math.min(dt, 0.05);
    this.time.value += step;
    this.stamp++;
    camera.updateMatrixWorld();
    this.stand(camera);
    this.coarse = this.quality === 'low' || (this.quality === 'medium' && this.regulars > (this.coarse ? CROWD_OFF : CROWD_ON));
    this.regulars = 0;
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    this.bones.begin();
    this.shadows.begin();
    this.gems.begin();
    this.bars.begin();
    this.wounds.begin();
    this.arterial = false;
    this.owners.length = 0;
    for (const p of frame.snapshot.players) {
      const build = builds?.get(p.id);
      if (!build) continue;
      this.arterial ||= build.includes('bat.rend.3');
      if (p.id === frame.localId || frame.guestIds.includes(p.id)) this.owners.push({ p, build });
    }
    for (const cast of this.casts) cast.batch.begin();
    this.stats.drawn = 0;

    for (const p of frame.snapshot.players) {
      this.drawPlayer(p, classOf(p.id), step);
      // On a shared screen you look at your friends anyway, so that is where to show who is hurt.
      if (p.id === frame.localId || frame.guestIds.includes(p.id) || !frame.crew.includes(p.id) || p.status !== 'alive' || p.hp >= p.maxHp) continue;
      const top = HERO_GEM_HEIGHT[classOf(p.id)] + 13;
      this.bars.add(this.anchorX(p.x, top), top, this.anchorZ(p.y, top), 13, p.hp / p.maxHp, p.shield / p.maxHp, -1);
    }
    for (const e of frame.snapshot.enemies) this.drawEnemy(e, step);
    this.sweep(this.players);
    this.sweep(this.enemies);

    for (const cast of this.casts) cast.batch.end();
    this.bones.end();
    this.shadows.end();
    this.gems.end();
    this.bars.end();
    this.wounds.end();
    this.debris.update(step);
    this.stats.ms = performance.now() - started;
  }

  handleEvent(e: GameEvent): void {
    switch (e.type) {
      case 'hit': {
        const m = this.enemies.get(e.target);
        if (!m) return;
        m.flash = Math.max(m.flash, e.crit ? 1 : 0.7);
        m.sinceHurt = 0;
        m.punch.kick(e.crit ? -9 : -5);
        // A tick of damage every frame must not glue anyone to the floor.
        if (m.sinceHold > HOLD_EVERY) {
          m.hold = e.crit ? 0.08 : 0.045;
          m.sinceHold = 0;
        }
        return;
      }
      case 'hurt': {
        const m = this.players.get(e.player);
        if (!m) return;
        m.flash = 1;
        m.punch.kick(-9);
        return;
      }
      case 'cast': {
        const m = this.players.get(e.player);
        if (m && e.ability === 'primary') {
          m.combo = e.combo;
          m.comboKnown = true;
        }
        return;
      }
      case 'kill':
        // Bosses get their big burst from 'boss-dead'; phantoms only from here.
        this.shatter(e.kind, e.x, e.y, e.elite, e.awakened, false);
        return;
      case 'boss-dead':
        this.shatter(e.kind, e.x, e.y, true, true, true);
        return;
      case 'died': {
        const m = this.players.get(e.player);
        if (m) m.gone = true;
        return;
      }
    }
  }

  setQuality(quality: CreatureQuality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.group.remove(this.debris.mesh);
    this.debris.dispose();
    this.debris = new Debris(DEBRIS_CAPACITY[quality], this.lighting);
    this.group.add(this.debris.mesh);
  }

  /** Three-quarter bust on a transparent background. Rendered once for all classes, then only copied. */
  portrait(classId: ClassId, size: number): HTMLCanvasElement {
    this.portraits ??= this.portraitsNow();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (context) {
      context.imageSmoothingQuality = 'high';
      context.drawImage(this.portraits[classId], 0, 0, size, size);
    }
    return canvas;
  }

  icon(id: string, size: number): HTMLCanvasElement {
    return drawIcon(id, size);
  }

  /** Model facts for tooling. */
  describe(kind: ClassId | EnemyKind): { triangles: number; light: number; bones: number; height: number } | null {
    this.finishModels();
    const cast = this.heroes[kind as ClassId] ?? this.foes[kind as EnemyKind];
    const rig = cast?.batch.rig;
    return rig ? { triangles: rig.triangles, light: cast.light?.batch.rig.triangles ?? 0, bones: rig.bones.length, height: Math.round(rig.height) } : null;
  }

  dispose(): void {
    for (const cast of this.casts) cast.batch.dispose();
    this.material.dispose();
    this.bones.texture.dispose();
    this.shadows.dispose();
    this.gems.dispose();
    this.bars.dispose();
    this.wounds.dispose();
    this.debris.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }

  private finishModels(): void {
    while (this.pending.length > 0) this.pending.shift()?.();
  }

  private heroRigs(): Record<ClassId, Rig> {
    this.finishModels();
    return Object.fromEntries(CLASS_IDS.map((id) => [id, this.heroes[id].batch.rig])) as Record<ClassId, Rig>;
  }

  private portraitsNow(): Record<ClassId, HTMLCanvasElement> {
    const work = renderPortraits(this.heroRigs());
    for (;;) {
      const step = work.next();
      if (step.done) return step.value;
    }
  }

  /**
   * The game camera looks down 55 degrees, which would show nothing but hats. Models are sheared away from it in
   * world space, so they read as if seen from about 40 degrees while their feet stay where the sim says.
   */
  private stand(camera: THREE.Camera): void {
    const e = camera.matrixWorld.elements;
    const flat = Math.hypot(e[8], e[10]) || 1;
    this.cameraYaw = Math.atan2(e[10], e[8]);
    this.cheat = clamp01((e[9] - 0.4) / 0.35);
    this.lean.value.set(-e[8] / flat, -e[10] / flat).multiplyScalar(LEAN * this.cheat);
  }

  /** Applies the lean and plays the head to the camera: chin up when facing it, a cheated three-quarter in profile. */
  private pose(cast: Cast, m: Motion, face: Face): void {
    const { pose, rig } = cast.batch;
    pose.leanX = this.lean.value.x;
    pose.leanZ = this.lean.value.y;
    pose.squat = 1 + (SQUAT - 1) * this.cheat;
    pose.reset();
    cast.animate(pose, m);
    if (face.size === 1 && face.tilt === 0) return;
    const off = wrapAngle(this.cameraYaw - m.yaw - m.look * -1);
    const side = Math.sin(off);
    const front = Math.cos(off);
    const k = this.cheat * (1 - m.fallen);
    const head = rig.index('head');
    const size = 1 + (face.size - 1) * this.cheat;
    pose.turn(head, side * -0.16 * k, side * -face.turn * k, face.tilt * (front > 0 ? 0.35 + front * 0.65 : 0.35 + front * 0.35) * k);
    pose.size(head, size, size, size);
  }

  /** Overlay anchor at height y above a creature, following the lean. */
  private anchorX(x: number, y: number): number {
    return x + this.lean.value.x * y;
  }

  private anchorZ(z: number, y: number): number {
    return z + this.lean.value.y * y;
  }

  private register(batch: RigBatch, animate: Animator): Cast {
    const cast: Cast = { batch, animate };
    this.casts.push(cast);
    this.group.add(cast.batch.mesh);
    return cast;
  }

  private motion(map: Map<number, Motion>, id: number, x: number, z: number, yaw: number): Motion {
    let m = map.get(id);
    if (!m) {
      m = this.pool.pop() ?? new Motion();
      m.start(id, x, z, yaw);
      map.set(id, m);
    }
    m.seen = this.stamp;
    return m;
  }

  private sweep(map: Map<number, Motion>): void {
    for (const [id, m] of map) {
      if (m.seen === this.stamp) continue;
      map.delete(id);
      this.pool.push(m);
    }
  }

  /** Shared follow-through: heading, stride, springs, decay timers. */
  private advance(m: Motion, x: number, z: number, vx: number, vy: number, heading: number, turn: number, nominal: number, strideRate: number, dt: number): void {
    const speed = Math.hypot(vx, vy);
    const dyaw = wrapAngle(heading - m.yaw);
    const applied = dyaw * (1 - Math.exp(-turn * dt));
    m.yaw = wrapAngle(m.yaw + applied);
    m.pace += (Math.min(1.4, speed / nominal) - m.pace) * (1 - Math.exp(-12 * dt));
    m.stride += speed * strideRate * dt;
    m.clock += dt;
    m.dt = dt;
    if (dt > 0) {
      m.sway.step(Math.max(-1.2, Math.min(1.2, -applied / dt * 0.12)), dt);
      m.drag.step(Math.max(-1, Math.min(1, ((speed - m.prevSpeed) / dt) * 0.0012)), dt);
      m.punch.step(0, dt);
    }
    m.prevSpeed += (speed - m.prevSpeed) * (1 - Math.exp(-14 * dt));
    m.x = x;
    m.z = z;
    m.flash = Math.max(0, m.flash - dt * 8);
    m.dissolve = Math.max(0, m.dissolve - dt * 2.6);
    m.sinceHurt += dt;
    m.lift = 0;
    m.shadow = 1;
  }

  /** Snapshots arrive slower than frames: run the action clock locally and ease it towards the sim's. */
  private clockAction(m: Motion, action: Motion['action'], t: number, dt: number): void {
    const off = t - m.t;
    m.t = m.action === action && Math.abs(off) < 0.1 ? m.t + dt + off * 0.2 : t;
    m.action = action;
  }

  private visible(x: number, y: number, z: number, radius: number): boolean {
    this.sphere.center.set(x, y, z);
    this.sphere.radius = radius;
    return this.frustum.intersectsSphere(this.sphere);
  }

  private drawPlayer(p: PlayerSnap, classId: ClassId, dt: number): void {
    const cast = this.heroes[classId];
    const m = this.motion(this.players, p.id, p.x, p.y, p.aim);
    const attacking = p.action !== 'none' && p.action !== 'dash';
    m.sinceAttack = attacking ? 0 : m.sinceAttack + dt;
    const speed = Math.hypot(p.vx, p.vy);
    const course = Math.atan2(p.vy, p.vx);
    const facing = p.action === 'dash' ? (speed > 1 ? course : m.yaw) : speed > 25 && m.sinceAttack > 0.7 ? course : p.aim;
    this.advance(m, p.x, p.y, p.vx, p.vy, p.status === 'alive' ? facing : m.yaw, p.action === 'dash' ? 40 : attacking ? 26 : 13, CLASSES[classId].moveSpeed, 0.092, dt);
    if (p.action === 'primary' && (m.action !== 'primary' || p.actionT < m.t - 0.08)) {
      if (!m.comboKnown) m.combo++;
      m.comboKnown = false;
    }
    if (p.status !== 'alive') m.action = 'none';
    else if (p.action !== 'none') this.clockAction(m, p.action, p.actionT, dt);
    else {
      // The sim's action window is short; let the follow-through finish on our own clock.
      m.t += dt;
      if (m.t > FOLLOW_THROUGH[m.action as PlayerAction]) m.action = 'none';
    }
    m.look += (Math.max(-1, Math.min(1, wrapAngle(p.aim - m.yaw))) * -1 - m.look) * (1 - Math.exp(-14 * dt));
    m.reviving = p.revive;
    m.fallen += ((p.status === 'downed' ? 1 : 0) - m.fallen) * (1 - Math.exp(-9 * dt));
    if (m.fallen < 0.004) m.fallen = 0;

    const colour = HERO_COLORS[classId];
    const bob = Math.sin(m.clock * 2.4);
    if (p.status === 'dead') {
      if (!m.gone) m.gone = true;
      // Only the gem stays, drifting over the spot.
      this.gems.add(p.x, 26 + bob * 2, p.y, 3.4, 17, colour.r, colour.g, colour.b, 0.35 + bob * 0.1, m.clock * 0.7);
      return;
    }
    m.gone = false;
    this.pose(cast, m, FACES[classId]);
    const o = cast.batch.add(p.x, m.lift, p.y, -m.yaw, 1);
    if (o < 0) return;
    const d = cast.batch.data;
    // Enemies flash white when struck; a hero flashes red, so the two are never confused.
    d[o + 1] = m.flash * 0.25;
    d[o + 2] = smooth(m.dissolve);
    d[o + 3] = 0;
    if (m.flash > 0) this.tint(d, o, OUCH, Math.min(1, m.flash * 1.2) * 0.8);
    else this.tint(d, o, p.shield > 0 ? WARD : WHITE, p.shield > 0 ? 0.22 : 0);
    d[o + 8] = colour.r;
    d[o + 9] = colour.g;
    d[o + 10] = colour.b;
    d[o + 11] = p.invulnerable ? 1.6 + Math.sin(m.clock * 24) * 0.6 : 0.4;
    this.stats.drawn++;
    this.shadows.glow(p.x, p.y, 27, colour.r, colour.g, colour.b, 0.1 + bob * 0.01);
    const low = 1 - m.fallen;
    this.shadows.add(p.x, p.y, (classId === 'snake' ? 17 : 14) * m.shadow, (classId === 'bat' ? 19 : 13) * m.shadow, m.yaw, 0.62 * m.shadow);
    const y = (HERO_GEM_HEIGHT[classId] + m.lift * 0.6 + bob * 1.3) * low + (22 + bob) * m.fallen;
    const lagX = -p.vx * 0.012;
    const lagZ = -p.vy * 0.012;
    const charge = p.ult >= 1 ? 0.3 + Math.sin(m.clock * 6) * 0.15 : 0;
    const dim = m.fallen > 0.5 ? 0.45 + 0.3 * Math.sin(m.clock * 7) : 1;
    this.gems.add(this.anchorX(p.x + lagX, y), y, this.anchorZ(p.y + lagZ, y), 3.9 + charge * 1.2, 15 + charge * 14, colour.r * dim, colour.g * dim, colour.b * dim, 0.34 + charge * 0.6, m.clock * (1.1 + charge * 5));
  }

  private drawEnemy(e: EnemySnap, dt: number): void {
    const full = this.foes[e.kind];
    if (!full) return;
    const m = this.motion(this.enemies, e.id, e.x, e.y, e.aim);
    const def = ENEMIES[e.kind];
    const boss = BOSSES.has(e.kind);
    if (!boss) dt = this.hitstop(e, m, dt);
    const speed = Math.hypot(e.vx, e.vy);
    const heading = e.action === 'move' && speed > 12 && e.kind !== 'raccoon' && e.kind !== 'owl' ? Math.atan2(e.vy, e.vx) : e.aim;
    const rate = e.action === 'stunned' ? 0 : boss ? 6 : e.action === 'windup' || e.action === 'attack' ? 16 : 9;
    this.advance(m, e.x, e.y, e.vx, e.vy, heading, rate, Math.max(40, def.speed), 1.5 / Math.max(6, def.radius * e.scale), dt);
    this.clockAction(m, e.action, e.actionT, dt);
    m.awakened = e.awakened || (boss && e.phase > 0);
    m.elite = e.elite;
    m.phase = e.phase;
    if (e.hp < m.hp - 1e-4) m.sinceHurt = 0;
    m.hp = e.hp;
    m.ghostHp = Math.max(e.hp, m.ghostHp - (m.sinceHurt > 0.35 ? dt * 0.7 : 0));
    const hidden = e.action === 'hidden';
    m.buried += ((hidden ? 1 : 0) - m.buried) * (1 - Math.exp(-(hidden ? 14 : 22) * dt));
    if (m.buried < 0.004) m.buried = 0;

    const reach = def.radius * e.scale * 3 + 20;
    if (!this.visible(e.x, 12 * e.scale, e.y, reach)) return;
    if (!boss) this.regulars++;
    const cast = this.coarse && !e.elite && full.light ? full.light : full;
    this.pose(cast, m, FACES[e.kind]);
    const o = cast.batch.add(e.x, m.lift * e.scale, e.y, -m.yaw, e.scale);
    if (o < 0) return;
    this.stats.drawn++;
    const d = cast.batch.data;
    const affix = e.elite && e.affixes.length > 0 ? AFFIX_COLORS[e.affixes[0]] : HOSTILE;
    // A boss fills much of the screen and is hit constantly; a full flash would strobe.
    d[o + 1] = boss ? m.flash * 0.25 : m.flash;
    d[o + 2] = smooth(m.dissolve);
    d[o + 3] = e.awakened || e.elite || boss ? 1 : 0;
    if (e.action === 'windup' && !boss) {
      // Everything that is about to hurt you warms up first.
      const w = clamp01(m.t * 2.2);
      this.tint(d, o, HOSTILE, 0.1 + 0.2 * w * (0.5 + 0.5 * Math.sin(m.clock * 26)));
    } else if (e.shield > 0) this.tint(d, o, WARD, 0.3);
    else if (e.slowed) this.tint(d, o, FROST, 0.36);
    else if (e.bleeds > 0) this.tint(d, o, BLOOD, 0.3 + 0.12 * Math.sin(m.clock * 9));
    else this.tint(d, o, WHITE, 0);
    d[o + 8] = affix.r;
    d[o + 9] = affix.g;
    d[o + 10] = affix.b;
    d[o + 11] = e.elite ? 1.5 : e.awakened ? 0.9 : 0.12;

    const foot = FOOTPRINT[e.kind] ?? [1.2, 1.1];
    const size = def.radius * e.scale * m.shadow * (1 - smooth(m.dissolve) * 0.6);
    this.shadows.add(e.x, e.y, size * foot[0], size * foot[1], m.yaw, 0.55 * Math.max(0.35, m.shadow));
    if (e.elite && !hidden) this.eliteCue(e, m, affix, def.radius);
    if (e.action === 'stunned') {
      // Three sparks circling the head. The oldest shorthand there is, and readable at any size.
      const y = (full.batch.rig.height + 3) * e.scale + m.lift;
      const orbit = def.radius * e.scale * 0.7 + 2;
      for (let i = 0; i < 3; i++) {
        const a = m.clock * 5 + i * 2.094;
        this.gems.add(
          this.anchorX(e.x, y) + Math.cos(a) * orbit, y + Math.sin(a * 2) * 0.8, this.anchorZ(e.y, y) + Math.sin(a) * orbit,
          1.9, 6, STARS.r, STARS.g, STARS.b, 0.5, a, 0.9
        );
      }
    }
    if (!boss && e.elite && (e.hp < 0.999 || m.ghostHp > e.hp)) {
      const top = (cast.batch.rig.height + 9) * e.scale + m.lift;
      this.bars.add(this.anchorX(e.x, top), top, this.anchorZ(e.y, top), 13 * e.scale, e.hp, e.shield, m.ghostHp);
    }
    if (this.owners.some(({ build }) => countsBleeds(build, e))) {
      // A boss is taller than the view has room for, so its marks ride on its chest.
      const y = (cast.batch.rig.height * 0.6 + 8) * e.scale + m.lift;
      const ripe = this.owners.some(({ p, build }) => canCashIn(p, build, e));
      const beat = ripe ? 0.5 + 0.5 * Math.sin(this.time.value * 9) : 0;
      this.wounds.add(this.anchorX(e.x, y), y, this.anchorZ(e.y, y), 18, e.bleeds, this.arterial && e.bleeds >= MAX_BLEEDS, beat);
    }
  }

  /** Freezes a struck body for a few frames, then lets it catch up with its knockback. Returns the time that passes for it. */
  private hitstop(e: EnemySnap, m: Motion, dt: number): number {
    m.sinceHold += dt;
    const held = m.hold > 0;
    if (held) {
      m.hold -= dt;
      m.slipX = m.x - e.x;
      m.slipZ = m.z - e.y;
      if (Math.abs(m.slipX) + Math.abs(m.slipZ) > MAX_SLIP) m.slipX = m.slipZ = m.hold = 0;
    } else {
      const k = Math.exp(-28 * dt);
      m.slipX *= k;
      m.slipZ *= k;
    }
    e.x += m.slipX;
    e.y += m.slipZ;
    return held ? dt * 0.1 : dt;
  }

  /** One small readable extra per affix, on top of the crown. */
  private eliteCue(e: EnemySnap, m: Motion, colour: THREE.Color, radius: number): void {
    const r = radius * e.scale;
    const top = r * 1.6 + m.lift;
    this.shadows.glow(e.x, e.y, r * 2.6, colour.r, colour.g, colour.b, 0.2 + 0.05 * Math.sin(m.clock * 4));
    for (let i = 0; i < e.affixes.length; i++) {
      const affix = e.affixes[i];
      const c = AFFIX_COLORS[affix];
      const a = m.clock * (affix === 'storm' ? 6 : affix === 'blink' ? 3.4 : 1.8) + i * 3.14;
      if (affix === 'volatile') {
        const beat = 0.5 + 0.5 * Math.sin(m.clock * 10);
        this.gems.add(e.x, top + 6, e.y, 1.6 + beat * 1.4, r * (0.8 + beat * 0.5), c.r, c.g, c.b, 0.4 + beat * 0.4, a);
        continue;
      }
      const n = affix === 'splitting' ? 2 : affix === 'warded' ? 4 : 3;
      for (let k = 0; k < n; k++) {
        const b = a + (k / n) * Math.PI * 2;
        const wobble = affix === 'storm' ? Math.sin(m.clock * 31 + k * 9) * 3 : 0;
        const y = affix === 'leech' ? 4 + (((m.clock * 0.8 + k / n) % 1) * top) : top * 0.55 + wobble;
        const orbit = r * (affix === 'leech' ? 1 : 1.55);
        const jitter = affix === 'blink' && Math.sin(m.clock * 9 + k * 4) < -0.3 ? 0 : 1;
        this.gems.add(e.x + Math.cos(b) * orbit, y, e.y + Math.sin(b) * orbit, 2 * jitter, 6 * jitter, c.r, c.g, c.b, 0.4, a * 2, affix === 'storm' ? 2.2 : 1.3);
      }
    }
  }

  private tint(d: Float32Array, o: number, c: THREE.Color, amount: number): void {
    d[o + 4] = c.r;
    d[o + 5] = c.g;
    d[o + 6] = c.b;
    d[o + 7] = amount;
  }

  private shatter(kind: EnemyKind, x: number, z: number, elite: boolean, awakened: boolean, finale: boolean): void {
    const cast = this.foes[kind];
    if (!cast || !this.visible(x, 10, z, 60)) return;
    const { debris, height } = cast.batch.rig;
    const boss = BOSSES.has(kind);
    const share = this.quality === 'low' ? 0.45 : this.quality === 'medium' ? 0.75 : 1;
    const pieces = Math.round((finale ? 150 : elite || boss ? 40 : 14) * share);
    const scale = elite && !boss ? 1.35 : 1;
    const samples = debris.length / 6;
    // Cosmetic only, so Math.random is fine here.
    const yaw = Math.random() * 6.28;
    const cos = Math.cos(yaw) * scale;
    const sin = Math.sin(yaw) * scale;
    const offset = Math.floor(Math.random() * samples);
    for (let i = 0; i < pieces; i++) {
      const s = ((offset + i * 7) % samples) * 6;
      const px = debris[s] * cos + debris[s + 2] * sin;
      const pz = debris[s + 2] * cos - debris[s] * sin;
      const py = debris[s + 1] * scale;
      scratch.set(px, 0, pz).normalize();
      const push = (boss ? 90 : 42) + Math.random() * (boss ? 170 : 95);
      const spark = awakened && i % 4 === 0;
      debrisColor.setRGB(debris[s + 3], debris[s + 4], debris[s + 5], THREE.SRGBColorSpace);
      if (spark) debrisColor.copy(HOSTILE);
      this.debris.spawn(
        x + px, py, z + pz,
        scratch.x * push + (Math.random() - 0.5) * 60, 60 + Math.random() * 110 + (py / height) * 50, scratch.z * push + (Math.random() - 0.5) * 60,
        (boss ? 4.5 : spark ? 1.5 : 2.3) * (0.6 + Math.random() * 0.8) * scale,
        debrisColor.r, debrisColor.g, debrisColor.b, spark ? 1 : 0
      );
    }
  }
}
