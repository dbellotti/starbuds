import * as THREE from 'three';

import { couchCentre, couchSpan } from '@starbuds/shared';
import type { ClassId, GameEvent, LevelData, PlayerSnap, Snapshot } from '@starbuds/shared';

import { DEFAULT_SETTINGS, watched, type GameRenderer, type RenderFrame, type Settings } from '../contracts';
import { modest } from './calm';
import { CameraRig } from './cameraRig';
import { Creatures } from './creatures';
import { Decals, Lights } from './decals';
import { Effects } from './effects';
import { Governor } from './governor';
import { applyPalette, createShadowMaterial, createStaticMaterial, shared } from './materials';
import { CLASS_RGB, METEOR, PALETTES, rgb, type Rgb } from './palette';
import { Numbers, Particles } from './particles';
import { ProjectileArt } from './projectiles';
import { drawAmbience, drawHeroGround, drawLocalRing, drawOrbitals, drawPickups, drawStage } from './scenery';
import { Shapes } from './shapes';
import type { Brush } from './stage';
import { buildWorld, emptyWorld, type WorldMeshes } from './terrain';
import { Vista, type MenuScene } from './vista';
import { drawZones } from './zones';

const PARTICLES = 1300;
const NEUTRAL: Rgb = rgb(METEOR);
const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
/** Milliseconds of terrain building when a level arrives, and per frame after that while the rest fills in. */
const FIRST_SLICE = 45;
const FRAME_SLICE = 5;

/** A phone on its side. In CSS pixels, like the breakpoint in touch.css. */
const SMALL_SCREEN = 560;

class WorldRenderer implements GameRenderer {
  readonly stats = { fps: 60, frameMs: 0, drawCalls: 0, triangles: 0, worldMs: 0, quality: 'medium' as 'low' | 'medium' | 'high' };
  private canvas!: HTMLCanvasElement;
  private gl!: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly rig = new CameraRig();
  private readonly governor = new Governor();
  private settings: Settings = DEFAULT_SETTINGS;
  private creatures: Creatures | null = null;

  private readonly ground = createStaticMaterial();
  private readonly shadow = createShadowMaterial();
  private readonly terrain = new THREE.Group();
  private world: WorldMeshes | null = null;
  /** Terrain still being built, nearest chunks first. */
  private building: Generator<void, void> | null = null;
  private level: LevelData | null = null;
  private vista: Vista | null = null;
  private mode: 'none' | 'game' | MenuScene = 'none';

  private brush!: Brush;
  private numbers!: Numbers;
  private effects!: Effects;
  private readonly projectiles = new ProjectileArt();
  private readonly classes = new Map<number, ClassId>();
  private readonly picked = new Set<ClassId>();
  private last: RenderFrame | null = null;
  private needsSnap = true;

  private readonly builds = new Map<number, readonly string[]>();
  private readonly classOf = (id: number): ClassId => this.classes.get(id) ?? 'hen';
  private readonly colorOf = (id: number): Rgb => {
    const cls = this.classes.get(id);
    return cls ? CLASS_RGB[cls] : NEUTRAL;
  };

  async init(canvas: HTMLCanvasElement, settings: Settings, onProgress: (p: number) => void): Promise<void> {
    this.canvas = canvas;
    this.settings = settings;
    this.governor.configure(settings.quality);
    this.gl = new THREE.WebGLRenderer({
      canvas, antialias: this.governor.tier !== 'low', stencil: true, alpha: false, powerPreference: 'high-performance'
    });
    this.gl.info.autoReset = false;
    onProgress(0.1);
    await breathe();

    const shapes = new Shapes();
    await breathe();
    const decals = new Decals();
    const lights = new Lights();
    const particles = new Particles(PARTICLES);
    this.numbers = new Numbers();
    this.brush = { shapes, decals, lights, particles, time: 0, dt: 0, density: 1, flash: 1, calm: 1, own: [], modest: 1, spray: 1 };
    this.effects = new Effects(
      this.brush, this.numbers,
      { trauma: (n) => this.rig.addTrauma(n), punch: (n) => this.rig.addPunch(n) },
      this.colorOf,
      (id) => this.last?.snapshot.players.find((p) => p.id === id) ?? null
    );
    this.scene.add(this.terrain, lights.mesh, decals.mesh, shapes.group, particles.mesh, this.numbers.mesh);
    onProgress(0.15);
    await breathe();
    const creatures = this.actors();
    await breathe();
    await creatures.warmup((p) => onProgress(0.15 + p * 0.55));

    const vista = new Vista(this.ground);
    for (const step = vista.build(); !step.next().done;) await breathe();
    this.vista = vista;
    this.scene.add(vista.group);
    onProgress(0.85);
    await breathe();
    this.resize();
    this.applySettings(settings);
    await this.compile(vista.camera, (p) => onProgress(0.85 + p * 0.15));
  }

  /** Every shader once, one per step, so none compiles in the middle of a fight. */
  private async compile(camera: THREE.Camera, onProgress: (p: number) => void): Promise<void> {
    const seen = new Map<THREE.Material, THREE.Mesh>();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      if (!seen.has(mesh.material)) seen.set(mesh.material, mesh);
    });
    let done = 0;
    this.gl.setViewport(0, 0, 8, 8);
    for (const mesh of seen.values()) {
      // Drivers put off the real work until something is drawn, so draw one instance of it behind the loading screen.
      const alone = new THREE.Scene();
      const proxy = new THREE.Mesh(mesh.geometry, mesh.material);
      proxy.frustumCulled = false;
      alone.add(proxy);
      const g = mesh.geometry as THREE.InstancedBufferGeometry;
      const count = g.instanceCount;
      if (count === 0) g.instanceCount = 1;
      this.gl.render(alone, camera);
      g.instanceCount = count;
      onProgress((done += 1) / seen.size);
      await breathe();
    }
    this.adopt();
  }

  private actors(): Creatures {
    if (!this.creatures) {
      this.creatures = new Creatures(this.governor.tier);
      this.scene.add(this.creatures.group);
    }
    return this.creatures;
  }

  loadLevel(level: LevelData): void {
    this.unloadLevel();
    this.level = level;
    const density = { low: 0.45, medium: 0.8, high: 1 }[this.governor.tier];
    this.world = emptyWorld(level);
    this.building = buildWorld(level, density, level.spawn, this.world);
    this.construct(FIRST_SLICE);
    this.effects.clear();
    this.brush.particles.reset();
    this.numbers.reset();
    this.needsSnap = true;
    this.mode = 'none';
  }

  /** Carries on building terrain for about `budget` ms. */
  private construct(budget: number): void {
    const { building, world } = this;
    if (!building || !world) return;
    const until = performance.now() + budget;
    do {
      if (building.next().done) this.building = null;
    } while (this.building && performance.now() < until);
    for (const g of world.ground.splice(0)) this.terrain.add(freeze(new THREE.Mesh(g, this.ground)));
    for (const g of world.shadows.splice(0)) {
      const m = freeze(new THREE.Mesh(g, this.shadow));
      m.renderOrder = 1;
      this.terrain.add(m);
    }
  }

  private unloadLevel(): void {
    this.building = null;
    for (const child of [...this.terrain.children]) {
      ((child as THREE.Mesh).geometry).dispose();
      this.terrain.remove(child);
    }
    this.world = null;
    this.level = null;
  }

  setPlayers(players: Array<{ id: number; classId: ClassId; name: string; build?: readonly string[] }>): void {
    this.classes.clear();
    this.builds.clear();
    this.picked.clear();
    for (const p of players) {
      this.classes.set(p.id, p.classId);
      this.builds.set(p.id, p.build ?? []);
      this.picked.add(p.classId);
    }
  }

  handleEvents(events: GameEvent[], localId: number): void {
    if (events.length === 0) return;
    this.effects.handle(events, localId);
    for (const e of events) {
      this.creatures?.handleEvent(e);
      if (e.type === 'boss-spawn' && this.level) this.effects.bossWakes(this.level.bossArena.x, this.level.bossArena.y);
      if (e.type !== 'shard-done' && e.type !== 'shard-start') continue;
      const shard = this.last?.snapshot.stage.shards[e.index];
      if (shard && e.type === 'shard-done') this.effects.shardDone(shard.x, shard.y);
      else if (shard) this.effects.shardWakes(shard.x, shard.y);
    }
  }

  render(frame: RenderFrame, dt: number): void {
    const started = performance.now();
    const b = this.brush;
    const { snapshot, localId, guestIds } = frame;
    if (this.mode !== 'game' && this.level) this.enter('game', PALETTES[this.level.biome]);
    this.last = frame;
    this.construct(FRAME_SLICE);
    const step = Math.min(dt, 0.1);
    this.begin(snapshot.paused ? 0 : step);

    const hero = watched(snapshot.players, localId, guestIds);
    this.effects.guestIds = guestIds;
    // Whoever is being watched has the stage to themselves.
    b.own = [localId, ...guestIds, hero?.id ?? 0].filter((id) => id > 0);
    b.modest = modest(snapshot.players.filter((p) => p.status === 'alive' && !b.own.includes(p.id)).length);
    this.effects.friendNumbers = this.canvas.clientHeight > SMALL_SCREEN;
    const couch = snapshot.players.filter((p) => (p.id === localId || guestIds.includes(p.id)) && p.status !== 'dead');
    if (hero) {
      const crew = snapshot.players.filter((p) => frame.crew.includes(p.id) && p.status !== 'dead');
      const shares = crew.length > 1;
      const at = shares ? couchCentre(crew) : hero;
      if (this.needsSnap) this.rig.snap(at.x, at.y);
      this.needsSnap = false;
      this.rig.follow(at.x, at.y, hero.aim, step, shares ? couchSpan(crew, this.rig.aspect) : 0);
    }
    this.openView(hero, couch.filter((p) => p !== hero), snapshot);
    for (let i = 0; i < 4; i += 1) {
      const p = snapshot.players[i];
      if (p) shared.uPush.value[i].set(p.x, p.y, 26);
      else shared.uPush.value[i].set(1e6, 1e6, 1);
    }

    if (this.world && this.level) {
      drawAmbience(b, this.world, this.rig.focus.x, this.rig.focus.z, PALETTES[this.level.biome].mote);
    }
    drawHeroGround(b, snapshot.players, this.colorOf, localId, guestIds);
    drawStage(b, snapshot.stage, snapshot.enemies);
    drawPickups(b, snapshot.pickups);
    drawOrbitals(b, snapshot.orbitals, snapshot.players, this.colorOf);
    this.effects.update(b.dt);
    drawZones(b, snapshot.zones, this.colorOf, couch.length > 0 || !hero ? couch : [hero]);
    drawLocalRing(b, snapshot.players, this.colorOf, localId, guestIds);
    this.projectiles.draw(b, snapshot.projectiles, this.colorOf);
    this.stats.worldMs += (performance.now() - started - this.stats.worldMs) * 0.1;
    this.creatures?.update(frame, this.classOf, snapshot.paused ? 0 : step, this.rig.camera, this.builds);
    this.finish(this.rig.camera, started);
  }

  private openView(hero: PlayerSnap | undefined, friends: PlayerSnap[], snapshot: Snapshot): void {
    const { uHero, uBoss, uFriends } = shared;
    const { width, height } = this.canvas;
    uHero.value.set(0, 0, 0, 1);
    uBoss.value.set(0, 0, 0, 1);
    if (hero && hero.status !== 'dead') this.rig.reveal(uHero.value, hero.x, hero.y, 62, width, height);
    uFriends.value.forEach((hole, i) => {
      hole.set(0, 0, 0, 1);
      const friend = friends[i];
      if (friend) this.rig.reveal(hole, friend.x, friend.y, 62, width, height);
    });
    if (snapshot.stage.bossId === 0) return;
    for (const e of snapshot.enemies) if (e.id === snapshot.stage.bossId) this.rig.reveal(uBoss.value, e.x, e.y - 14, 105, width, height);
  }

  renderMenu(dt: number, scene: MenuScene): void {
    const started = performance.now();
    if (!this.vista) return;
    if (this.mode !== scene) this.enter(scene, this.vista.palettes[scene]);
    const step = Math.min(dt, 0.1);
    this.begin(step);
    shared.uHero.value.set(0, 0, 0, 1);
    shared.uBoss.value.set(0, 0, 0, 1);
    for (const hole of shared.uFriends.value) hole.set(0, 0, 0, 1);
    for (const p of shared.uPush.value) p.set(1e6, 1e6, 1);
    const frame = this.vista.draw(this.brush, scene, step, this.rig.camera.aspect, this.picked);
    this.creatures?.update(frame, this.vista.classOf, step, this.vista.camera);
    this.finish(this.vista.camera, started);
  }

  private enter(mode: 'game' | MenuScene, palette: (typeof PALETTES)[keyof typeof PALETTES]): void {
    this.mode = mode;
    this.terrain.visible = mode === 'game';
    if (this.vista) this.vista.group.visible = mode !== 'game';
    applyPalette(palette);
    (this.shadow.uniforms.uShade.value as THREE.Vector3).set(...palette.shadow);
    this.gl.setClearColor(new THREE.Color().setRGB(...palette.fog, THREE.SRGBColorSpace), 1);
    this.effects.clear();
    this.brush.modest = 1;
    this.brush.particles.reset();
    this.numbers.reset();
  }

  private begin(dt: number): void {
    const b = this.brush;
    b.dt = dt;
    b.time += dt;
    shared.uTime.value = b.time;
    b.shapes.begin();
    b.decals.begin();
    b.lights.begin();
  }

  private finish(camera: THREE.Camera, started: number): void {
    const b = this.brush;
    b.shapes.end();
    b.decals.end();
    b.lights.end();
    b.particles.flush();
    this.numbers.flush();
    this.gl.info.reset();
    this.gl.render(this.scene, camera);
    const { stats } = this;
    stats.drawCalls = this.gl.info.render.calls;
    stats.triangles = this.gl.info.render.triangles;
    stats.frameMs += (performance.now() - started - stats.frameMs) * 0.1;
    if (this.governor.tick(started)) this.adopt();
    stats.fps = Math.round(this.governor.fps);
  }

  /** Applies the governor's current tier and scale. */
  private adopt(): void {
    const { tier } = this.governor;
    this.stats.quality = tier;
    this.brush.density = { low: 0.4, medium: 0.75, high: 1 }[tier];
    this.creatures?.setQuality(tier);
    this.gl.setPixelRatio(this.governor.pixelRatio());
    this.gl.setSize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight, false);
  }

  toWorld(sx: number, sy: number): { x: number; y: number } {
    return this.rig.toWorld(sx, sy);
  }

  toScreen(x: number, y: number): { x: number; y: number } {
    return this.rig.toScreen(x, y);
  }

  applySettings(settings: Settings): void {
    if (settings.quality !== this.settings.quality) this.governor.configure(settings.quality);
    this.settings = settings;
    this.rig.shake = settings.screenShake;
    this.effects.showNumbers = settings.damageNumbers;
    this.brush.flash = settings.reducedFlashing ? 0.35 : 1;
    this.adopt();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.rig.resize(rect.width > 0 ? rect : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });
    this.adopt();
  }

  portrait(classId: ClassId, size: number): HTMLCanvasElement {
    return this.actors().portrait(classId, size);
  }

  icon(id: string, size: number): HTMLCanvasElement {
    return this.actors().icon(id, size);
  }
}

function freeze(m: THREE.Mesh): THREE.Mesh {
  m.matrixAutoUpdate = false;
  return m;
}

export function createRenderer(): GameRenderer {
  return new WorldRenderer();
}
