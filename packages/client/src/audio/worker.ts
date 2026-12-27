import { BLOCK_FRAMES, TrackRenderer } from './music/render';
import { compose, type TrackId } from './music/tracks';
import type { FromWorker, ToWorker } from './protocol';
import { renderSfx } from './sfx/bank';
import { SFX, SFX_NAMES } from './sfx/catalog';

/** Renders all music and sound effects, one small step at a time so requests can be re-ordered. */

interface Job {
  priority: number;
  /** Does about 50-200 ms of work. Returns false when finished. */
  step(): boolean;
}

const scope = globalThis as unknown as { postMessage(m: FromWorker, t?: Transferable[]): void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null };
const jobs = new Map<string, Job>();
let sampleRate = 32000;
let running = false;

function trackJob(id: TrackId, priority: number): Job {
  let renderer: TrackRenderer | null = null;
  let index = 0;
  let ms = 0;
  return {
    priority,
    step() {
      const start = performance.now();
      if (!renderer) {
        renderer = new TrackRenderer(compose(id), sampleRate);
        const { score, frames } = renderer;
        scope.postMessage({
          type: 'meta',
          meta: {
            id, bpm: score.bpm, barBeats: score.barBeats, pulse: score.pulse, tonic: score.tonic, minor: score.minor, stems: score.stems,
            block: BLOCK_FRAMES, intro: frames.intro, loop: frames.loop, total: frames.total
          }
        });
      }
      const stems = renderer.renderChunk();
      scope.postMessage({ type: 'chunk', id, index: index++, stems }, stems.flatMap((s) => [s.mid.buffer, s.side.buffer, s.scale.buffer]));
      ms += performance.now() - start;
      if (!renderer.done) return true;
      scope.postMessage({ type: 'track-done', id, ms });
      return false;
    }
  };
}

function sfxJob(): Job {
  // Menus and heroes first: they are heard first.
  const order = SFX_NAMES.slice().sort((a, b) => rank(a) - rank(b));
  const queue = order.flatMap((name) => Array.from({ length: SFX[name].variants }, (_, variant) => ({ name, variant })));
  let ms = 0;
  return {
    priority: 50,
    step() {
      const start = performance.now();
      while (queue.length && performance.now() - start < 40) {
        const { name, variant } = queue.shift()!;
        const channels = renderSfx(name, variant, sampleRate).map(toInt16);
        scope.postMessage({ type: 'sfx', name, variant, channels }, channels.map((c) => c.buffer));
      }
      ms += performance.now() - start;
      if (queue.length) return true;
      scope.postMessage({ type: 'sfx-done', ms });
      return false;
    }
  };
}
const toInt16 = (x: Float32Array): Int16Array => Int16Array.from(x, (v) => Math.round(v * 32767));
const rank = (name: string): number => (name.startsWith('ui') ? 0 : name.startsWith('cast') || name.startsWith('hit') ? 1 : 2);

const channel = new MessageChannel();
channel.port1.onmessage = () => {
  let best: string | null = null;
  for (const [key, job] of jobs) if (best === null || job.priority > (jobs.get(best) as Job).priority) best = key;
  if (best === null) {
    running = false;
    return;
  }
  if (!(jobs.get(best) as Job).step()) jobs.delete(best);
  channel.port2.postMessage(0);
};
function wake(): void {
  if (running) return;
  running = true;
  channel.port2.postMessage(0);
}

scope.onmessage = ({ data }) => {
  if (data.type === 'init') {
    sampleRate = data.sampleRate;
    jobs.set('sfx', sfxJob());
  } else if (data.type === 'track') {
    const job = jobs.get(data.id);
    if (job) job.priority = data.priority;
    else jobs.set(data.id, trackJob(data.id, data.priority));
  } else {
    jobs.delete(data.id);
  }
  wake();
};
