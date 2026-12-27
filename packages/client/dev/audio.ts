import type { GameEvent } from '@starbuds/shared';
import { createAudio } from '../src/audio';
import { SFX_NAMES } from '../src/audio/sfx/catalog';
import { DEFAULT_SETTINGS, type MusicScene, type UiSound } from '../src/contracts';

/** Development jukebox: audition every track, layer and sound. Open /dev/audio.html on the Vite server. */
const audio = createAudio();
const settings = { ...DEFAULT_SETTINGS };
audio.setPlayers([{ id: 1, classId: 'hen' }, { id: 2, classId: 'frog' }, { id: 3, classId: 'bat' }, { id: 4, classId: 'snake' }]);
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const button = (parent: string, label: string, run: (b: HTMLButtonElement) => void): void => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => void audio.unlock().then(() => run(b));
  $(parent).append(b);
};

const scenes: Array<[string, MusicScene, number]> = [
  ['Title', 'title', 0], ['Lobby', 'lobby', 0], ['Farm', 'farm', 0], ['Boss: Howler', 'boss', 0], ['Wood', 'wood', 1], ['Boss: Harvester', 'boss', 1],
  ['Crater', 'crater', 2], ['Boss: Heart', 'boss', 2], ['Victory', 'victory', 0], ['Defeat', 'defeat', 0], ['Silence', 'none', 0]
];
for (const [label, scene, stage] of scenes) button('scenes', label, () => audio.setScene(scene, stage));

let intensity = 0;
$<HTMLInputElement>('intensity').oninput = (e) => {
  intensity = Number((e.target as HTMLInputElement).value);
  $('iv').textContent = intensity.toFixed(2);
};
$<HTMLInputElement>('muffle').onchange = (e) => audio.setMuffled((e.target as HTMLInputElement).checked);
$<HTMLInputElement>('health').oninput = (e) => audio.setHealth(Number((e.target as HTMLInputElement).value));
$<HTMLInputElement>('music').oninput = (e) => { settings.music = Number((e.target as HTMLInputElement).value); audio.applySettings(settings); };
$<HTMLInputElement>('sfxv').oninput = (e) => { settings.sfx = Number((e.target as HTMLInputElement).value); audio.applySettings(settings); };

const at = { x: 0, y: 0 };
const spread = (i: number): { x: number; y: number } => ({ x: Math.cos(i * 2.4) * (40 + i * 6), y: Math.sin(i * 2.4) * (40 + i * 6) });
const send = (...events: GameEvent[]): void => audio.handleEvents(events, 1, at);
const massacre = (n: number): GameEvent[] => Array.from({ length: n }, (_, i) => [
  { type: 'hit', target: i, ...spread(i), amount: 40, crit: i % 5 === 0, source: 1 } as const,
  { type: 'kill', kind: (['crow', 'fox', 'boar', 'husk', 'moth'] as const)[i % 5], ...spread(i), elite: i === 0, awakened: i % 4 === 0, source: 1 } as const,
  { type: 'fx', fx: 'explosion', ...spread(i), x2: 0, y2: 0, radius: 60, owner: 1 } as const
]).flat();
button('situations', '40 deaths at once', () => send(...massacre(40)));
for (let p = 1; p <= 4; p++) {
  button('situations', `Class ${p} attack x6`, () => {
    for (let i = 0; i < 6; i++) setTimeout(() => {
      send({ type: 'cast', player: p, ability: 'primary', combo: i });
      setTimeout(() => audio.handleEvents([{ type: 'hit', target: 1, x: 60, y: 0, amount: 22, crit: i === 5, source: p }], p, at), 90);
    }, i * 340);
  });
}
button('situations', 'Vacuum 24 motes', () => {
  for (let i = 0; i < 24; i++) setTimeout(() => send({ type: 'pickup', player: 1, kind: i % 8 === 7 ? 'xp-big' : 'xp', x: 0, y: 0 }), i * 65);
});
button('situations', 'Level up', () => send({ type: 'level-up', player: 1, level: 2 }));
button('situations', 'Boss phase 2', () => send({ type: 'boss-phase', phase: 1 }));
button('situations', 'Boss dies', () => send({ type: 'boss-dead', kind: 'howler', x: 0, y: 0 }));
for (const name of SFX_NAMES) {
  button('sfx', name, () => {
    if (name.startsWith('ui-')) audio.ui(name.slice(3) as UiSound);
    else audio.debugPlay(name);
  });
}

let analyser: AnalyserNode | null = null;
const wave = new Float32Array(2048);
const scope = $<HTMLCanvasElement>('scope').getContext('2d') as CanvasRenderingContext2D;
let peak = 0;
function frame(): void {
  requestAnimationFrame(frame);
  audio.setIntensity(intensity);
  const { library, music, context, output, voices } = audio.debug;
  if (context && output && !analyser) {
    analyser = context.createAnalyser();
    output.connect(analyser);
  }
  if (analyser) {
    analyser.getFloatTimeDomainData(wave);
    scope.clearRect(0, 0, 1100, 120);
    scope.strokeStyle = '#4ff2e0';
    scope.beginPath();
    let power = 0;
    wave.forEach((v, i) => { scope.lineTo(i * 1100 / wave.length, 60 - v * 58); power += v * v; peak = Math.max(peak * 0.9999, Math.abs(v)); });
    scope.stroke();
    $('stats').dataset.rms = String(Math.sqrt(power / wave.length));
    $('stats').dataset.peak = String(peak);
  }
  const deck = music?.current;
  $('stats').textContent = [
    `playing ${music?.playingId ?? '-'}  intensity ${music?.intensity.toFixed(2) ?? '-'}  voices ${voices}  peak ${(20 * Math.log10(peak + 1e-9)).toFixed(1)} dBFS`,
    `layers ${deck?.meta.stems.map((s, i) => `${s.name} ${deck.gains[i].gain.value.toFixed(2)}`).join('  ') ?? '-'}`,
    `memory ${(library.bytes / 1e6).toFixed(1)} MB  sfx ${library.sfxMs.toFixed(0)} ms`,
    ...[...library.tracks.values()].map((t) => `  ${t.id}: ${t.chunks.length} chunks${t.done ? ` in ${t.renderMs.toFixed(0)} ms` : '...'} ${(t.bytes / 1e6).toFixed(1)} MB`)
  ].join('\n');
}
frame();
Object.assign(window, { audio, massacre, send });
