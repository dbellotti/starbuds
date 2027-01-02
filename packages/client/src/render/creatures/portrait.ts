import * as THREE from 'three';

import { CLASS_COLORS, CLASS_IDS, type ClassId } from '@starbuds/shared';

import { HERO_ANIMATORS } from './anim-heroes';
import { BoneTexture, createCreatureMaterial, type Lighting, RigBatch } from './batch';
import type { Rig } from './kit';
import { Motion } from './motion';
import { Gems } from './overlays';

const SIZE = 512;

/** Camera framing per bust: body yaw (camera sits towards +Z), focus height, view height, sideways shift. */
const FRAMING: Record<ClassId, { yaw: number; y: number; span: number; x: number }> = {
  hen: { yaw: -1.2, y: 31, span: 37, x: 0.5 },
  frog: { yaw: -1.98, y: 25, span: 38, x: -0.5 },
  bat: { yaw: -1.2, y: 30, span: 38, x: 0.5 },
  snake: { yaw: -1.02, y: 31, span: 36, x: 2.5 }
};

/** Renders all four busts with one short-lived WebGL context, released at the end. Yields between busts. */
export function* renderPortraits(rigs: Record<ClassId, Rig>): Generator<void, Record<ClassId, HTMLCanvasElement>> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  const light: Lighting = {
    sky: new THREE.Color(0.38, 0.4, 0.6),
    ground: new THREE.Color(0.26, 0.17, 0.2),
    key: new THREE.Color(1.04, 0.9, 0.74),
    keyDirection: new THREE.Vector3(-0.55, 0.6, 0.6).normalize()
  };
  const bones = new BoneTexture();
  const material = createCreatureMaterial(bones, light, { value: 0 });
  const result = {} as Record<ClassId, HTMLCanvasElement>;
  for (const id of CLASS_IDS) {
    const scene = new THREE.Scene();
    const rig = rigs[id];
    const batch = new RigBatch(rig, material, bones, 1);
    const gems = new Gems(1, light);
    scene.add(batch.mesh, gems.mesh);
    const frame = FRAMING[id];
    const m = new Motion();
    m.start(1, 0, 0, 0);
    m.clock = 0.9;
    m.beat = 5.85;
    m.look = 0.12;
    bones.begin();
    batch.pose.reset();
    HERO_ANIMATORS[id](rig)(batch.pose, m);
    const o = batch.add(0, 0, 0, frame.yaw, 1);
    const colour = new THREE.Color(CLASS_COLORS[id]);
    batch.data.set([0, 0, 0, 1, 1, 1, 0, colour.r, colour.g, colour.b, 1], o + 1);
    batch.end();
    bones.end();
    gems.begin();
    gems.end();
    const camera = new THREE.PerspectiveCamera(22, 1, 1, 600);
    const distance = frame.span / 2 / Math.tan((11 * Math.PI) / 180);
    camera.position.set(frame.x, frame.y + distance * 0.12, distance);
    camera.lookAt(frame.x, frame.y, 0);
    renderer.render(scene, camera);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    canvas.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
    result[id] = canvas;
    batch.dispose();
    gems.dispose();
    yield;
  }
  material.dispose();
  bones.texture.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return result;
}
