import * as THREE from 'three';

import { VIEW_HEIGHT } from '@starbuds/shared';

import { shared } from './materials';

const FOV = 30;
const PITCH = (55 * Math.PI) / 180;
/** Portrait and very narrow windows still see this much ground. */
const MIN_WIDTH = 520;
/** Aim lands on bodies, not on the grass behind them. */
const AIM_PLANE = 10;
const LOOK = 46;

/** Follow camera: critically damped chase, slight look-ahead, trauma shake, zoom punches. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 60, 2600);
  readonly focus = new THREE.Vector3();
  shake = 1;
  private readonly look = new THREE.Vector2();
  /** Extra height for a shared screen; 1 is the usual view. */
  private wide = 1;
  private trauma = 0;
  private punch = 0;
  private time = 0;
  private width = 1;
  private height = 1;
  private left = 0;
  private top = 0;
  private readonly ray = new THREE.Vector3();
  private readonly out = { x: 0, y: 0 };
  /** Last cursor position as -1..1 from the screen centre, and how stale it is. */
  private pointerX = 0;
  private pointerY = 0;
  private pointerAge = 9;

  resize(rect: { left: number; top: number; width: number; height: number }): void {
    this.left = rect.left;
    this.top = rect.top;
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  /** 0..1. Accumulates, so overlapping blasts feel bigger without ever running away. */
  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount * (1 - this.trauma * 0.5));
  }

  /** Positive leans in. */
  addPunch(amount: number): void {
    this.punch = Math.min(0.08, Math.max(this.punch, amount));
  }

  snap(x: number, z: number): void {
    this.focus.set(x, 0, z);
    this.look.set(0, 0);
    this.trauma = 0;
    this.punch = 0;
  }

  get aspect(): number {
    return this.camera.aspect;
  }

  /** `span` holds a shared screen: no leaning towards one player's cursor, and room for both. */
  follow(x: number, z: number, aim: number, dt: number, span = 0): void {
    this.time += dt;
    this.pointerAge += dt;
    const live = this.pointerAge < 0.5;
    const lean = span > 0 ? 0 : 1;
    const lookX = lean * (live ? this.pointerX * LOOK : Math.cos(aim) * LOOK * 0.55);
    const lookZ = lean * (live ? -this.pointerY * LOOK : Math.sin(aim) * LOOK * 0.55);
    const k = 1 - Math.exp(-dt * 4);
    this.look.x += (lookX - this.look.x) * k;
    this.look.y += (lookZ - this.look.y) * k;
    const chase = 1 - Math.exp(-dt * 14);
    if (Math.hypot(x - this.focus.x, z - this.focus.z) > 700) this.focus.set(x, 0, z);
    this.focus.x += (x - this.focus.x) * chase;
    this.focus.z += (z - this.focus.z) * chase;
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.punch *= Math.exp(-dt * 11);

    const want = span > 0 ? span / VIEW_HEIGHT : 1;
    // Quick to make room, slow to take it back.
    this.wide += (want - this.wide) * (1 - Math.exp(-dt * (want > this.wide ? 6 : 2)));
    const height = Math.max(VIEW_HEIGHT * this.wide, MIN_WIDTH / this.camera.aspect) * (1 - this.punch);
    const distance = height / 2 / Math.tan((FOV * Math.PI) / 360);
    const s = this.trauma * this.trauma * this.shake;
    const t = this.time * 34;
    const sx = (Math.sin(t) + Math.sin(t * 1.71 + 1)) * 0.5 * s * 15;
    const sy = (Math.sin(t * 1.23 + 2) + Math.sin(t * 2.07)) * 0.5 * s * 11;
    const cx = this.focus.x + this.look.x + sx;
    const cz = this.focus.z + this.look.y + sy;
    const cam = this.camera;
    cam.position.set(cx, Math.sin(PITCH) * distance, cz + Math.cos(PITCH) * distance);
    cam.rotation.set(-PITCH, 0, Math.sin(t * 0.83) * s * 0.022, 'YXZ');
    this.publish(height);
  }

  /** Writes the camera-derived shader uniforms. */
  publish(span: number): void {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    shared.uRight.value.set(e[0], e[1], e[2]);
    shared.uUp.value.set(e[4], e[5], e[6]);
    shared.uFocus.value.set(this.focus.x + this.look.x * 0.5, 0, this.focus.z + this.look.y * 0.5 - 20);
    const k = span / VIEW_HEIGHT;
    shared.uFall.value.set(235 * k, 590 * k);
  }

  /** Aims a hole in tall scenery at a spot on the ground, for whoever stands there. */
  reveal(hole: THREE.Vector4, x: number, z: number, radius: number, bufferWidth: number, bufferHeight: number): void {
    const v = this.ray.set(x, 12, z).applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -v.z;
    v.applyMatrix4(this.camera.projectionMatrix);
    hole.set((v.x * 0.5 + 0.5) * bufferWidth, (v.y * 0.5 + 0.5) * bufferHeight, depth, (bufferHeight * radius) / VIEW_HEIGHT);
  }

  toWorld(sx: number, sy: number): { x: number; y: number } {
    const nx = ((sx - this.left) / this.width) * 2 - 1;
    const ny = 1 - ((sy - this.top) / this.height) * 2;
    this.pointerX = Math.max(-1, Math.min(1, nx));
    this.pointerY = Math.max(-1, Math.min(1, ny));
    this.pointerAge = 0;
    const o = this.camera.position;
    const d = this.ray.set(nx, ny, 0.5).unproject(this.camera).sub(o);
    const t = d.y < -1e-4 ? (AIM_PLANE - o.y) / d.y : 0;
    this.out.x = o.x + d.x * t;
    this.out.y = o.z + d.z * t;
    return this.out;
  }

  /** A spot on the ground, in CSS pixels. */
  toScreen(x: number, z: number): { x: number; y: number } {
    const v = this.ray.set(x, 0, z).project(this.camera);
    this.out.x = this.left + (v.x * 0.5 + 0.5) * this.width;
    this.out.y = this.top + (0.5 - v.y * 0.5) * this.height;
    return this.out;
  }
}
