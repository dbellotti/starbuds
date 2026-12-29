import { CLASSES, MUTATIONS, SKILL_NODES } from '@starbuds/shared';
import type { Draft, DraftCard, RoomPlayer } from '@starbuds/shared';

import { key } from './controls';
import type { Ctx } from './ctx';
import { gem, h } from './dom';
import { focusable } from './nav';
import { stacksOf } from './stats';
import { DRAFT_LINES } from './words';

/** Ignore picks this soon after cards appear: the player was probably still fighting. */
const SOLO_GUARD_MS = 420;
const COOP_GUARD_MS = 250;
const SLOTS = ['card1', 'card2', 'card3'] as const;
const RARITY_NAME: Record<DraftCard['rarity'], string> = { common: 'Common', rare: 'Rare', epic: 'Epic', skill: 'Skill', capstone: 'Capstone' };

export interface DraftView {
  /** Solo: a full-screen layer. */
  solo: HTMLElement;
  /** Co-op: a row the HUD places above the vitals. */
  coop: HTMLElement;
  readonly open: boolean;
  /** `ownerId` is whoever the cards are for, when it may not be the local player. */
  set(draft: Draft | null, ownerId?: number): void;
  pick(index: number): void;
  reroll(): void;
}

export function createDraft(ctx: Ctx, onChange: () => void): DraftView {
  const solo = h('section', 'draft-solo');
  const coop = h('section', 'draft-coop');
  solo.hidden = coop.hidden = true;
  let draft: Draft | null = null;
  let cards: HTMLElement[] = [];
  let shownAt = 0;
  let settled = false;
  let ownerId = 0;
  const owner = (): RoomPlayer | undefined => ctx.room?.players.find((p) => p.id === ownerId) ?? ctx.me;
  /** The room's build list lags a pick by a tick; the next draft can arrive before it. */
  let lastPick = { id: '', buildSize: -1 };

  function cardFace(card: DraftCard, index: number, compact: boolean): HTMLElement {
    const node = SKILL_NODES[card.id];
    const mutation = MUTATIONS[card.id];
    const have = stacksOf(owner()?.build ?? []);
    let foot: HTMLElement;
    if (node) {
      const branch = CLASSES[node.classId].branches.find((b) => b.id === node.branchId);
      const pips = h('span', 'pips', ...[1, 2, 3, 4, 5].map((tier) => h('i', tier < node.tier ? 'is-on' : tier === node.tier ? 'is-next' : '')));
      foot = h('span', 'card-foot', h('span', '', branch?.name ?? ''), pips);
    } else {
      const unseen = lastPick.id === card.id && lastPick.buildSize === owner()?.build.length ? 1 : 0;
      const count = (have.get(card.id) ?? 0) + unseen;
      const max = mutation?.maxStacks ?? 1;
      const pips = h('span', 'pips', ...Array.from({ length: max }, (_, i) => h('i', i < count ? 'is-on' : i === count ? 'is-next' : '')));
      foot = h('span', 'card-foot', h('span', '', count > 0 ? `Have ${count} of ${max}` : `Stacks to ${max}`), pips);
    }
    const face = focusable(h(
      'button', `card rarity-${card.rarity}`,
      h('span', 'card-key', key(SLOTS[index])),
      h('span', 'card-art', h('i', 'card-rays'), ctx.icon(card.id, compact ? 3.4 : 7.5)),
      h('span', 'card-rarity', RARITY_NAME[card.rarity]),
      h('strong', 'card-name', node?.name ?? mutation?.name ?? card.id),
      h('span', 'card-text', node?.description ?? mutation?.description ?? ''),
      foot
    ));
    face.type = 'button';
    if (node) face.dataset.gem = node.classId;
    face.style.setProperty('--i', String(index));
    face.addEventListener('pointerenter', () => ctx.sound('hover'));
    face.addEventListener('click', () => pick(index));
    return face;
  }

  function pick(index: number): void {
    if (!draft || settled || !draft.cards[index]) return;
    if (performance.now() - shownAt < (ctx.room?.solo ? SOLO_GUARD_MS : COOP_GUARD_MS)) return;
    settled = true;
    const card = draft.cards[index];
    lastPick = { id: card.id, buildSize: owner()?.build.length ?? 0 };
    ctx.sound(card.rarity === 'epic' || card.rarity === 'capstone' ? 'card-epic' : 'card');
    cards.forEach((el, i) => el.classList.add(i === index ? 'is-picked' : 'is-passed'));
    ctx.actions.send({ type: 'draft-pick', draftId: draft.id, index });
  }

  function reroll(): void {
    if (!draft || settled || performance.now() - shownAt < COOP_GUARD_MS) return;
    if (draft.rerolls <= 0) {
      ctx.sound('error');
      return;
    }
    settled = true;
    ctx.sound('click');
    ctx.actions.send({ type: 'draft-reroll', draftId: draft.id });
  }

  return {
    solo,
    coop,
    get open() {
      return draft !== null;
    },
    set(next, id = 0) {
      draft = next;
      ownerId = id;
      settled = false;
      solo.hidden = coop.hidden = true;
      solo.replaceChildren();
      coop.replaceChildren();
      if (next) {
        const single = ctx.room?.solo === true;
        shownAt = performance.now();
        cards = next.cards.map((card, i) => cardFace(card, i, !single));
        const again = ctx.button([key(single ? 'reroll-menu' : 'reroll'), h('span', '', `Reroll ×${next.rerolls}`)], reroll, 'reroll', null);
        again.hidden = next.rerolls <= 0;
        const lines = DRAFT_LINES[next.kind];
        if (single) {
          const title = next.kind === 'skill' ? 'Learn something' : 'Mutate';
          const chooser = !ctx.alone && owner();
          const turn = chooser && h('strong', 'draft-turn', gem(), chooser.name);
          if (turn && chooser) turn.dataset.gem = chooser.classId;
          solo.append(h('header', '', turn, h('h2', '', title), h('p', '', lines[next.id % lines.length])), h('div', 'cards', ...cards), again);
        } else {
          coop.append(h('div', 'cards', ...cards), again);
        }
        (single ? solo : coop).hidden = false;
        ctx.sound(next.cards.some((c) => c.rarity === 'epic' || c.rarity === 'capstone') ? 'card-epic' : 'card');
      }
      onChange();
    },
    pick,
    reroll
  };
}
