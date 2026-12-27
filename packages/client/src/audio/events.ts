import type { ClassId, EnemyKind, GameEvent } from '@starbuds/shared';

import type { SfxName } from './sfx/catalog';
import type { PlayOptions } from './sfxPlayer';

/** Turns one frame of game events into a mix: nearest and loudest first, crowds summarised, you on top. */

const HEARING = 620;
const FAMILY: Record<EnemyKind, SfxName> = {
  crow: 'kill-bird', hawk: 'kill-bird', owl: 'kill-bird', fox: 'kill-beast', weasel: 'kill-beast', skunk: 'kill-beast', raccoon: 'kill-beast',
  boar: 'kill-boar', moth: 'kill-moth', husk: 'kill-husk', howler: 'kill-elite', harvester: 'kill-elite', heart: 'kill-elite'
};
const PENTATONIC = { minor: [0, 3, 5, 7, 10], major: [0, 2, 4, 7, 9] };
const HITS_PER_FRAME = 3;
const KILLS_PER_FRAME = 3;

export interface EventContext {
  localId: number;
  x: number;
  y: number;
  minor: boolean;
  now: number;
  classOf(player: number): ClassId | null;
  play(name: SfxName, options?: PlayOptions): boolean;
  duck(depth: number, seconds: number): void;
  bossPhase(phase: number): void;
}

export class EventMixer {
  private chain = 0;
  private lastPickup = -9;

  handle(events: GameEvent[], c: EventContext): void {
    let hits = 0;
    let crits = 0;
    const kills: Array<{ event: Extract<GameEvent, { type: 'kill' }>; near: number }> = [];
    for (const e of events) {
      const mine = 'player' in e ? e.player === c.localId : 'source' in e ? e.source === c.localId : 'owner' in e ? e.owner === c.localId : false;
      switch (e.type) {
        case 'hit': {
          const place = locate(e, c);
          if (e.crit && crits < 2 && mine) {
            crits++;
            c.play('hit-crit', place);
          }
          if (hits >= HITS_PER_FRAME) break;
          const who = c.classOf(e.source) ?? 'frog';
          // Big numbers land lower and harder.
          const weight = Math.min(1, Math.log2(1 + e.amount / 12) / 4);
          if (c.play(`hit-${who}`, { ...place, gain: place.gain * (mine ? 0.75 + weight * 0.5 : 0.35), pitch: -3.5 * weight })) hits++;
          break;
        }
        case 'kill':
          kills.push({ event: e, near: locate(e, c).gain });
          break;
        case 'hurt':
          if (mine) {
            c.play('hurt', { gain: Math.min(1.15, 0.65 + e.amount / 50) });
            c.duck(0.35, 0.22);
          } else c.play('hurt-ally', locate(e, c));
          break;
        case 'heal':
          if (mine && e.amount >= 2) c.play('heal', { gain: Math.min(1, 0.4 + e.amount / 25) });
          break;
        case 'cast': {
          const who = c.classOf(e.player);
          if (!who || e.ability === 'none') break;
          const heavy = who === 'frog' && e.ability === 'primary' && e.combo % 3 === 2;
          const name: SfxName = heavy ? 'cast-frog-heavy' : `cast-${who}-${e.ability}`;
          // Combo steps climb a little.
          c.play(name, { gain: mine ? 1 : 0.35, pitch: e.ability === 'primary' ? (e.combo % 3) * 0.7 : 0 });
          if (e.ability === 'ultimate') c.duck(mine ? 0.5 : 0.25, 0.7);
          break;
        }
        case 'enemy-cast':
          c.play(`foe-${e.kind}`, locate(e, c));
          break;
        case 'fx': {
          const place = locate(e, c);
          const share = e.owner === 0 ? 0.9 : mine ? 1 : 0.4;
          c.play(`fx-${e.fx}`, { ...place, gain: place.gain * share });
          if ((e.fx === 'collapse' || e.fx === 'thunder') && place.gain > 0.5 && share > 0.5) c.duck(e.fx === 'collapse' ? 0.55 : 0.2, 0.25);
          break;
        }
        case 'pickup':
          this.pickup(e, mine, c);
          break;
        case 'level-up':
          c.play('level-up', { gain: mine ? 1 : 0.35 });
          if (mine) c.duck(0.4, 0.8);
          break;
        case 'card-taken':
          c.play('card-taken', { gain: mine ? 1 : 0.3 });
          break;
        case 'downed':
          c.play('downed', { gain: mine ? 1 : 0.7 });
          c.duck(mine ? 0.7 : 0.4, 1);
          break;
        case 'revived':
          c.play('revived', { gain: mine ? 1 : 0.7 });
          c.duck(0.35, 0.8);
          break;
        case 'died':
          c.play('died', { gain: mine ? 1 : 0.7 });
          c.duck(0.6, 1.2);
          break;
        case 'shard-start':
          c.play('shard-start');
          break;
        case 'shard-done':
          c.play('shard-done');
          c.duck(0.6, 1);
          break;
        case 'boss-spawn':
          c.play('boss-spawn');
          c.duck(0.6, 1.4);
          c.bossPhase(0);
          break;
        case 'boss-phase':
          c.play('boss-phase');
          c.duck(0.65, 1);
          c.bossPhase(e.phase);
          break;
        case 'boss-dead':
          c.play('boss-dead');
          c.duck(0.9, 2.6);
          break;
        case 'rift-open':
          c.play('rift-open', { gain: 0.9 });
          break;
        case 'ping':
          c.play('ping', { ...locate(e, c), gain: 1 });
          break;
      }
    }
    if (kills.length) this.kills(kills, c);
  }

  private kills(kills: Array<{ event: Extract<GameEvent, { type: 'kill' }>; near: number }>, c: EventContext): void {
    kills.sort((a, b) => Number(b.event.elite) - Number(a.event.elite) || b.near - a.near);
    kills.slice(0, KILLS_PER_FRAME).forEach(({ event }, i) => {
      const place = locate(event, c);
      const gain = place.gain * (event.source === c.localId ? 1 : 0.55);
      // A few milliseconds apart reads as "many" instead of one loud smear.
      const at = c.now + i * 0.028;
      c.play(FAMILY[event.kind], { ...place, gain, at });
      if (event.elite) {
        c.play('kill-elite', { ...place, gain });
        c.duck(0.3, 0.3);
      } else if (event.awakened) c.play('kill-psi', { ...place, gain, at });
    });
    if (kills.length > KILLS_PER_FRAME) {
      c.play('kill-swarm', { gain: Math.min(1, 0.45 + kills.length / 40) });
      c.duck(Math.min(0.5, kills.length / 40), 0.3);
    }
  }

  private pickup(e: Extract<GameEvent, { type: 'pickup' }>, mine: boolean, c: EventContext): void {
    if (!mine) {
      if (e.kind === 'chest') c.play('pickup-chest', { gain: 0.4 });
      return;
    }
    if (e.kind === 'berry' || e.kind === 'chest') {
      c.play(e.kind === 'berry' ? 'pickup-berry' : 'pickup-chest');
      return;
    }
    if (c.now - this.lastPickup > 1.1) this.chain = 0;
    const scale = PENTATONIC[c.minor ? 'minor' : 'major'];
    // Climb two octaves, then keep trilling over the top one.
    const step = this.chain < 10 ? this.chain : 5 + (this.chain - 10) % 6;
    const pitch = scale[step % 5] + 12 * Math.floor(step / 5);
    const name: SfxName = e.kind === 'xp' ? 'pickup-xp' : e.kind === 'xp-big' ? 'pickup-big' : 'pickup-stardust';
    if (c.play(name, { pitch: pitch - 12 * (e.kind === 'stardust' ? 1 : 0), gain: 0.9 })) {
      this.chain++;
      this.lastPickup = c.now;
    }
  }
}

function locate(e: { x: number; y: number }, c: EventContext): { gain: number; pan: number } {
  const dx = e.x - c.x;
  const dy = e.y - c.y;
  const d = Math.hypot(dx, dy);
  const fade = Math.max(0, 1 - d / HEARING);
  return { gain: fade * (0.35 + 0.65 * fade), pan: Math.max(-0.75, Math.min(0.75, dx / 380)) };
}
