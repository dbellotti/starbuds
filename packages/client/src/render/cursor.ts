import type { ClassId } from '@starbuds/shared';
import { CLASS_COLORS } from '@starbuds/shared';

import { Pen, shade, type P } from './creatures/icons/pen';

/** CSS pixels. Browsers put the plain arrow back where a cursor bigger than 32 would stick out of the window. */
const SIZE = 48;
const INK = '#14101f';
const CREAM = 0xf2e3c2;

/** One of four cut shards around the point, as seen from the top one: the hero's gem, set in cream at the outer end. */
const OUTLINE: P[] = [[0, -7], [-15, -31], [-11, -49], [11, -49], [15, -31]];
const GEM: P[] = [[0, -14], [-10.5, -31], [10.5, -31]];
const SETTING: P[] = [[-10.5, -33], [-8, -45], [8, -45], [10.5, -33]];

function draw(classId: ClassId, density: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE * density;
  const c = canvas.getContext('2d');
  if (!c) return '';
  c.scale(canvas.width / 100, canvas.height / 100);
  c.translate(50, 50);
  const pen = new Pen(c, 7);
  const quarters = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2);
  // All ink first, or one shard's outline would cut into its neighbour.
  for (const turn of quarters) pen.at(0, 0, 1, turn, () => pen.fill(OUTLINE, INK));
  for (const turn of quarters) {
    pen.at(0, 0, 1, turn, () => {
      pen.gem(SETTING, CREAM, [0, -37], 0.25);
      pen.gem(GEM, CLASS_COLORS[classId], [0, -26], 0.4);
    });
  }
  pen.fill([[0, -6], [6, 0], [0, 6], [-6, 0]], INK);
  pen.fill([[0, -3.2], [3.2, 0], [0, 3.2], [-3.2, 0]], shade(CREAM, 0.6));
  return `url(${canvas.toDataURL()})`;
}

/**
 * The mouse cursor while fighting. It is the browser's own cursor with our picture on it, not something we draw each
 * frame, so it keeps up with the hand even when the game does not.
 */
export class Cursor {
  private shown: ClassId | 'hidden' | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** Null brings the ordinary arrow back; 'hidden' is for hands that hold a controller. Cheap to call every frame. */
  show(classId: ClassId | 'hidden' | null): void {
    if (classId === this.shown) return;
    this.shown = classId;
    const { style } = this.canvas;
    style.cursor = classId === 'hidden' ? 'none' : '';
    if (!classId || classId === 'hidden') return;
    const at = `${SIZE / 2} ${SIZE / 2}, crosshair`;
    const plain = draw(classId, 1);
    style.cursor = `${plain} ${at}`;
    // Sharp on dense screens. Browsers that do not know image-set keep the line above.
    style.cursor = `image-set(${plain} 1x, ${draw(classId, 2)} 2x) ${at}`;
  }
}
