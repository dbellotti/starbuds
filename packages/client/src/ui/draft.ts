import { CLASSES, MUTATIONS, SKILL_NODES } from '@starbuds/shared';
import type { Draft, DraftCard, RoomPlayer } from '@starbuds/shared';

import type { GuestDevice, InputAction } from '../contracts';
import { key, withKeys } from './controls';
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
  /** Solo and couch: a full-screen layer. */
  solo: HTMLElement;
  /** Co-op: a row the HUD places above the vitals. */
  coop: HTMLElement;
  /** The same for a second player at this computer. */
  guestCoop: HTMLElement;
  readonly open: boolean;
  /** What the host's menu navigation walks. */
  readonly scope: HTMLElement;
  /** `ownerId` is whoever the cards are for: the local player, or the second one at this computer. */
  set(draft: Draft | null, ownerId?: number): void;
  clear(): void;
  pick(index: number): void;
  reroll(): void;
  /** The second player's buttons. The keyboard focus is the host's, so they have a cursor of their own. */
  guest(action: InputAction): void;
}

/** One player's cards. */
interface Hand {
  readonly draft: Draft | null;
  readonly cards: HTMLElement[];
  readonly again: HTMLElement | null;
  readonly owner: RoomPlayer | undefined;
  deal(draft: Draft | null, compact: boolean): void;
  pick(index: number): void;
  reroll(): void;
  point(step: number): void;
  take(): void;
}

function createHand(ctx: Ctx, guest: boolean): Hand {
  let draft: Draft | null = null;
  let cards: HTMLElement[] = [];
  let again: HTMLElement | null = null;
  let shownAt = 0;
  let settled = false;
  let cursor = 0;
  const owner = (): RoomPlayer | undefined => (guest ? ctx.guestPlayer : ctx.me);
  /** The room's build list lags a pick by a tick; the next draft can arrive before it. */
  let lastPick = { id: '', buildSize: -1 };

  const device = (): GuestDevice | undefined => (!guest ? undefined : ctx.guest === 'keys' ? 'keys' : 'pad');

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
      // While the game waits a guest has a cursor instead; see `point`.
      !(guest && ctx.room?.solo) && h('span', 'card-key', key(SLOTS[index], false, device())),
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
    ctx.actions.send({ type: 'draft-pick', draftId: draft.id, index }, owner()?.id);
  }

  function reroll(): void {
    if (!draft || settled || performance.now() - shownAt < COOP_GUARD_MS) return;
    if (draft.rerolls <= 0) {
      ctx.sound('error');
      return;
    }
    settled = true;
    ctx.sound('click');
    ctx.actions.send({ type: 'draft-reroll', draftId: draft.id }, owner()?.id);
  }

  function point(step: number): void {
    if (!draft || settled) return;
    const next = (cursor + step + cards.length) % cards.length;
    if (step !== 0 && next !== cursor) ctx.sound('hover');
    cursor = next;
    cards.forEach((el, i) => el.classList.toggle('is-pointed', i === cursor));
  }

  return {
    get draft() {
      return draft;
    },
    get cards() {
      return cards;
    },
    get again() {
      return again;
    },
    get owner() {
      return owner();
    },
    deal(next, compact) {
      draft = next;
      settled = false;
      cursor = 0;
      cards = [];
      again = null;
      if (!next) return;
      shownAt = performance.now();
      cards = next.cards.map((card, i) => cardFace(card, i, compact));
      const cap = key(ctx.room?.solo ? 'reroll-menu' : 'reroll', false, device());
      again = ctx.button([cap, h('span', '', `Reroll ×${next.rerolls}`)], reroll, 'reroll', null);
      again.hidden = next.rerolls <= 0;
      if (guest && ctx.room?.solo) point(0);
    },
    pick,
    reroll,
    point,
    take: () => pick(cursor)
  };
}

export function createDraft(ctx: Ctx, onChange: () => void): DraftView {
  const solo = h('section', 'draft-solo');
  const coop = h('section', 'draft-coop');
  const guestCoop = h('section', 'draft-coop');
  const mine = createHand(ctx, false);
  const theirs = createHand(ctx, true);
  const columns = [mine, theirs].map((hand) => ({ hand, el: h('div', 'hand') }));
  solo.hidden = coop.hidden = guestCoop.hidden = true;

  const titleOf = (draft: Draft): string => (draft.kind === 'skill' ? 'Learn something' : 'Mutate');
  const lineOf = (draft: Draft): string => DRAFT_LINES[draft.kind][draft.id % DRAFT_LINES[draft.kind].length];

  /** Side by side, each at their own pace. The night waits for both. */
  function column({ hand, el }: (typeof columns)[number]): void {
    const { owner, draft, cards, again } = hand;
    const who = h('strong', 'draft-turn', gem(), owner?.name ?? '');
    el.dataset.gem = owner?.classId ?? '';
    el.classList.toggle('is-waiting', !draft);
    if (!draft) {
      const other = (hand === mine ? theirs : mine).owner?.name ?? 'your friend';
      el.replaceChildren(h('header', '', who, h('p', '', `Ready. Waiting for ${other}.`)));
      return;
    }
    const device = hand === mine ? undefined : ctx.guest === 'keys' ? 'keys' : 'pad';
    const help = h('p', 'hand-help', ...withKeys('{choose} choose, {take} take', device));
    el.replaceChildren(h('header', '', who, h('p', '', `${titleOf(draft)}. ${lineOf(draft)}`)), h('div', 'cards', ...cards), h('footer', '', help, again));
  }

  function row(hand: Hand, el: HTMLElement): void {
    el.hidden = !hand.draft;
    el.replaceChildren(...(hand.draft ? [h('div', 'cards', ...hand.cards), hand.again ?? ''] : []));
  }

  function lay(dealt: Hand): void {
    if (ctx.room?.solo !== true) {
      solo.hidden = true;
      if (dealt === mine) row(mine, coop);
      else row(theirs, guestCoop);
      return;
    }
    const couch = ctx.guestPlayer !== undefined;
    const { draft, cards, again } = mine;
    solo.hidden = !(draft || theirs.draft);
    coop.hidden = guestCoop.hidden = true;
    solo.classList.toggle('is-couch', couch);
    if (couch) {
      // Only what changed is rebuilt: the other hand keeps its cards, and the animation of a card just taken.
      for (const c of columns) if (c.hand === dealt || !c.hand.draft) column(c);
      if (columns.some((c) => c.el.parentElement !== solo)) solo.replaceChildren(...columns.map((c) => c.el));
      return;
    }
    solo.replaceChildren();
    if (draft) solo.append(h('header', '', h('h2', '', titleOf(draft)), h('p', '', lineOf(draft))), h('div', 'cards', ...cards), again ?? '');
  }

  return {
    solo,
    coop,
    guestCoop,
    get open() {
      return mine.draft !== null || theirs.draft !== null;
    },
    get scope() {
      return solo.classList.contains('is-couch') ? columns[0].el : solo;
    },
    set(next, id = 0) {
      const hand = id !== 0 && id === ctx.guestId ? theirs : mine;
      hand.deal(next, ctx.room?.solo !== true || ctx.guestPlayer !== undefined);
      lay(hand);
      if (next) ctx.sound(next.cards.some((c) => c.rarity === 'epic' || c.rarity === 'capstone') ? 'card-epic' : 'card');
      if (hand === mine) onChange();
    },
    clear() {
      for (const hand of [mine, theirs]) {
        hand.deal(null, true);
        lay(hand);
      }
    },
    pick: (index) => mine.pick(index),
    reroll: () => mine.reroll(),
    guest(action) {
      if (action === 'nav-up' || action === 'nav-left') theirs.point(-1);
      else if (action === 'nav-down' || action === 'nav-right') theirs.point(1);
      else if (action === 'nav-accept') theirs.take();
      else if (action === 'reroll') theirs.reroll();
      else if (action === 'card1') theirs.pick(0);
      else if (action === 'card2') theirs.pick(1);
      else if (action === 'card3') theirs.pick(2);
    }
  };
}
