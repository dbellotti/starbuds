import { CLASSES, MUTATION_IDS, MUTATIONS, RARITY_WEIGHT } from '@starbuds/shared';
import type { DraftCard, DraftKind } from '@starbuds/shared';

import { recomputeStats } from './players/stats';
import type { Player } from './types';
import type { World } from './world';

const CARDS = 3;

/** Adds a draft to the player's queue and presents it if none is showing. */
export function queueDraft(w: World, p: Player, kind: DraftKind): void {
  const queue = w.draftQueue.get(p.id) ?? [];
  queue.push(kind);
  w.draftQueue.set(p.id, queue);
  present(w, p);
}

/** Cards are rolled when shown, not when earned, so they always reflect the current build. */
function present(w: World, p: Player): void {
  const queue = w.draftQueue.get(p.id);
  while (queue && queue.length > 0 && !w.drafts.has(p.id)) {
    const kind = queue.shift() as DraftKind;
    const cards = kind === 'skill' ? skillCards(w, p) : mutationCards(w, p, CARDS, []);
    if (cards.length > 0) w.drafts.set(p.id, { id: w.id(), kind, cards, rerolls: usableRerolls(p, cards) });
  }
}

/** Skill nodes are fixed, so a hand of only nodes has nothing to reroll. */
function usableRerolls(p: Player, cards: DraftCard[]): number {
  return cards.some((c) => c.kind === 'mutation') ? p.rerolls : 0;
}

function nodeCards(p: Player): DraftCard[] {
  const cards: DraftCard[] = [];
  for (const branch of CLASSES[p.classId].branches) {
    const next = branch.nodes.find((n) => !p.build.has(n.id));
    if (next) cards.push({ id: next.id, kind: 'skill', rarity: next.tier === 5 ? 'capstone' : 'skill' });
  }
  return cards;
}

function skillCards(w: World, p: Player): DraftCard[] {
  const nodes = nodeCards(p);
  return [...nodes, ...mutationCards(w, p, CARDS - nodes.length, [])];
}

function mutationCards(w: World, p: Player, count: number, avoid: string[]): DraftCard[] {
  const open = MUTATION_IDS.filter((id) => (p.build.get(id) ?? 0) < MUTATIONS[id].maxStacks);
  const fresh = open.filter((id) => !avoid.includes(id));
  const pool = fresh.length >= count ? fresh : open;
  const cards: DraftCard[] = [];
  while (cards.length < count && pool.length > 0) {
    let total = 0;
    for (const id of pool) total += weight(id, p.stats.luck);
    let roll = w.rng.next() * total;
    let at = 0;
    while (at < pool.length - 1 && (roll -= weight(pool[at], p.stats.luck)) >= 0) at += 1;
    const [id] = pool.splice(at, 1);
    cards.push({ id, kind: 'mutation', rarity: MUTATIONS[id].rarity });
  }
  return cards;
}

function weight(id: string, luck: number): number {
  const { rarity } = MUTATIONS[id];
  // Per-rarity share, so adding more commons never dilutes the epics.
  const peers = RARITY_COUNT[rarity];
  return (RARITY_WEIGHT[rarity] * (rarity === 'common' ? 1 : luck)) / peers;
}

const RARITY_COUNT = { common: 0, rare: 0, epic: 0 };
for (const id of MUTATION_IDS) RARITY_COUNT[MUTATIONS[id].rarity] += 1;

/** The single way a card enters a build. */
export function takeCard(w: World, p: Player, id: string): void {
  p.build.set(id, (p.build.get(id) ?? 0) + 1);
  p.buildOrder.push(id);
  recomputeStats(p);
  w.emit({ type: 'card-taken', player: p.id, cardId: id });
}

export function pickDraft(w: World, playerId: number, draftId: number, index: number): boolean {
  const p = w.player(playerId);
  const draft = w.drafts.get(playerId);
  if (!p || !draft || draft.id !== draftId || !Number.isInteger(index)) return false;
  const card = draft.cards[index];
  if (!card) return false;
  w.drafts.delete(playerId);
  takeCard(w, p, card.id);
  present(w, p);
  return true;
}

export function rerollDraft(w: World, playerId: number, draftId: number): boolean {
  const p = w.player(playerId);
  const draft = w.drafts.get(playerId);
  if (!p || !draft || draft.id !== draftId || p.rerolls <= 0 || draft.rerolls <= 0) return false;
  p.rerolls -= 1;
  const kept = draft.cards.filter((c) => c.kind === 'skill');
  const old = draft.cards.filter((c) => c.kind === 'mutation').map((c) => c.id);
  const cards = [...kept, ...mutationCards(w, p, draft.cards.length - kept.length, old)];
  // A new id, so a click aimed at the old hand cannot land on the new one.
  w.drafts.set(playerId, { id: w.id(), kind: draft.kind, cards, rerolls: usableRerolls(p, cards) });
  return true;
}
