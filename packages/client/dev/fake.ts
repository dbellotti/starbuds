import { CLASSES, STAGES, emptyProfile } from '@starbuds/shared';
import type { ClassId, Draft, EnemySnap, PlayerSnap, Profile, RoomPlayer, RoomState, RunSummary, Snapshot, StagePhase } from '@starbuds/shared';

/** Hand-made data for the UI harness. Nothing here ships. */

export const profile: Profile = {
  ...emptyProfile(), stardust: 265, ranks: { grain: 3, spite: 1, clover: 1 }, nightUnlocked: 3, runs: 14, wins: 3,
  bestByClass: { hen: 17, frog: 6, snake: 12 }
};

export const BUILD = [
  'hen.storm.1', 'third-eye', 'hen.brood.1', 'swollen-lobe', 'hen.storm.2', 'split-thought', 'third-eye', 'hen.storm.3', 'second-meteor',
  'twitch', 'hen.foresight.1', 'moss-coat', 'swollen-lobe', 'hen.storm.4', 'psi-leech', 'third-eye'
];

const mate = (id: number, name: string, classId: ClassId, ready: boolean, build: string[] = []): RoomPlayer =>
  ({ id, name, classId, ready, connected: true, isHost: id === 1, build });

export function room(solo: boolean, phase: RoomState['phase'], build = BUILD): RoomState {
  const players = [mate(1, 'Turnip', 'hen', phase === 'playing', build)];
  if (!solo) {
    players.push(mate(2, 'Juniper <b>Mae</b>', 'frog', true), mate(3, 'Kestrel', 'bat', true), mate(4, 'Old Fenwick Barrow', 'snake', true));
  }
  return { code: 'MOTH', phase, solo, night: 2, players, summary: null };
}

export const player = (id: number, over: Partial<PlayerSnap> = {}): PlayerSnap => ({
  id, x: 1000 + id * 20, y: 1000, vx: 0, vy: 0, aim: 0, status: 'alive', action: 'none', actionT: 0, hp: 84, maxHp: 120, shield: 0,
  level: 9, xp: 90, xpNext: 160, secondaryCd: 0, secondaryCdMax: 6, dashCharges: 1, dashMax: 1, dashCd: 0, ult: 0.62, revive: 0,
  bleedout: 0, invulnerable: false, ack: 0, moveSpeed: 150, ...over
});

const enemy = (id: number, over: Partial<EnemySnap> = {}): EnemySnap => ({
  id, kind: 'fox', x: 1000 + (id % 13) * 40, y: 900 + (id % 7) * 40, vx: 0, vy: 0, aim: 0, hp: 1, shield: 0, action: 'move', actionT: 0,
  awakened: false, elite: false, affixes: [], scale: 1, slowed: false, bleeding: false, phase: 0, ...over
});

export function snapshot(phase: StagePhase, players: PlayerSnap[], index = 0): Snapshot {
  const enemies = Array.from({ length: 150 }, (_, i) => enemy(100 + i));
  if (phase === 'boss') enemies.push(enemy(99, { kind: STAGES[index].boss, hp: 0.71, x: 1700, y: 700 }));
  return {
    tick: 0, paused: false, players, enemies, projectiles: [], zones: [], orbitals: [], pickups: [], events: [],
    stage: {
      index, phase, timer: phase === 'hunt' ? 163 : 0, threat: 3, bossId: phase === 'boss' ? 99 : 0,
      rift: phase === 'cleared' ? { x: 700, y: 1500, progress: 0 } : null,
      shards: [
        { x: 1300, y: 200, progress: 1, done: true, active: false },
        { x: 1040, y: 1020, progress: 0.45, done: phase === 'boss', active: phase === 'hunt' },
        { x: 2200, y: 1300, progress: 0, done: phase === 'boss', active: false }
      ]
    }
  };
}

export const drafts: Record<'skill' | 'mutation' | 'epic', Draft> = {
  skill: {
    id: 1, kind: 'skill', rerolls: 2,
    cards: [{ id: 'hen.storm.5', kind: 'skill', rarity: 'capstone' }, { id: 'hen.brood.2', kind: 'skill', rarity: 'skill' }, { id: 'hen.foresight.2', kind: 'skill', rarity: 'skill' }]
  },
  mutation: {
    id: 2, kind: 'mutation', rerolls: 1,
    cards: [{ id: 'third-eye', kind: 'mutation', rarity: 'common' }, { id: 'volatile', kind: 'mutation', rarity: 'rare' }, { id: 'overmind', kind: 'mutation', rarity: 'epic' }]
  },
  epic: {
    id: 3, kind: 'mutation', rerolls: 0,
    cards: [{ id: 'chain-mind', kind: 'mutation', rarity: 'epic' }, { id: 'glass-skull', kind: 'mutation', rarity: 'rare' }, { id: 'long-legs', kind: 'mutation', rarity: 'common' }]
  }
};

export function summary(victory: boolean, solo: boolean): RunSummary {
  const one = (id: number, name: string, classId: ClassId, build: string[], stardust: number): RunSummary['players'][number] => ({
    id, name, classId, level: 14 + id, kills: 412 - id * 61, damage: 48211 - id * 6130, damageTaken: 611 + id * 97, revives: id % 3, stardust, build, stages: []
  });
  const nodes = (id: ClassId): string[] => CLASSES[id].branches.flatMap((b) => b.nodes.slice(0, 2).map((n) => n.id));
  const players = [one(1, 'Turnip', 'hen', BUILD, 148)];
  if (!solo) {
    players.push(one(2, 'Juniper <b>Mae</b>', 'frog', [...nodes('frog'), 'grudge', 'grudge', 'shell'], 131),
      one(3, 'Kestrel', 'bat', [...nodes('bat'), 'extra-tail', 'needle-mind'], 140), one(4, 'Old Fenwick Barrow', 'snake', [...nodes('snake'), 'echo'], 122));
  }
  return { victory, abandoned: false, seconds: victory ? 872 : 451, stage: victory ? 2 : 1, night: 2, killedBy: victory ? null : 'harvester', players };
}
