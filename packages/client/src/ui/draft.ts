import { CLASSES, MAX_PLAYERS, MUTATIONS, SKILL_NODES } from '@starbuds/shared';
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
  /** The same for everyone else at this computer, in the order they sat down. */
  guestCoops: readonly HTMLElement[];
  readonly open: boolean;
  /** What the host's menu navigation walks. */
  readonly scope: HTMLElement;
  /** `ownerId` is whoever the cards are for: the local player, or somebody else at this computer. */
  set(draft: Draft | null, ownerId?: number): void;
  clear(): void;
  pick(index: number): void;
  reroll(): void;
  /** A guest's buttons. The keyboard focus is the host's, so each has a cursor of their own. */
  guest(id: number, action: InputAction): void;
}

/** One player's cards. */
interface Hand {
  readonly draft: Draft | null;
  readonly cards: HTMLElement[];
  readonly again: HTMLElement | null;
  readonly owner: RoomPlayer | undefined;
  /** Fixed for a guest; the host's prompts follow what they use. */
  readonly device: GuestDevice | undefined;
  deal(draft: Draft | null, compact: boolean): void;
  pick(index: number): void;
  reroll(): void;
  point(step: number): void;
  take(): void;
}

/** `place` is 0 for the host and counts up through the guests. */
function createHand(ctx: Ctx, place: number): Hand {
  const guest = place > 0;
  let draft: Draft | null = null;
  let cards: HTMLElement[] = [];
  let again: HTMLElement | null = null;
  let shownAt = 0;
  let settled = false;
  let cursor = 0;
  const owner = (): RoomPlayer | undefined => (guest ? ctx.guestPlayers.find((p) => p.id === ctx.guests[place - 1]?.id) : ctx.me);
  /** The room's build list lags a pick by a tick; the next draft can arrive before it. */
  let lastPick = { id: '', buildSize: -1 };

  const device = (): GuestDevice | undefined => (!guest ? undefined : ctx.guests[place - 1]?.device ?? 'pad');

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
    get device() {
      return device();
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
  const hands = Array.from({ length: MAX_PLAYERS }, (_, place) => createHand(ctx, place));
  const mine = hands[0];
  const guestCoops = hands.slice(1).map(() => h('section', 'draft-coop'));
  const rows = [coop, ...guestCoops];
  const columns = hands.map((hand) => ({ hand, el: h('div', 'hand') }));
  for (const el of [solo, ...rows]) el.hidden = true;

  const handOf = (id: number): Hand => hands[ctx.guests.findIndex((g) => id !== 0 && g.id === id) + 1];

  const titleOf = (draft: Draft): string => (draft.kind === 'skill' ? 'Learn something' : 'Mutate');
  const lineOf = (draft: Draft): string => DRAFT_LINES[draft.kind][draft.id % DRAFT_LINES[draft.kind].length];

  /** Side by side, each at their own pace. The night waits for all of them. */
  function column({ hand, el }: (typeof columns)[number]): void {
    const { owner, draft, cards, again } = hand;
    const who = h('strong', 'draft-turn', gem(), owner?.name ?? '');
    el.dataset.gem = owner?.classId ?? '';
    el.classList.toggle('is-waiting', !draft);
    if (!draft) {
      const others = hands.flatMap((x) => (x.draft && x.owner ? [x.owner.name] : []));
      const names = others.length > 1 ? `${others.slice(0, -1).join(', ')} and ${others.at(-1)}` : others[0] ?? 'the others';
      el.replaceChildren(h('header', '', who, h('p', '', `Ready. Waiting for ${names}.`)));
      return;
    }
    const help = h('p', 'hand-help', ...withKeys('{choose} choose, {take} take', hand.device));
    el.replaceChildren(h('header', '', who, h('p', '', `${titleOf(draft)}. ${lineOf(draft)}`)), h('div', 'cards', ...cards), h('footer', '', help, again));
  }

  function row(hand: Hand, el: HTMLElement): void {
    el.hidden = !hand.draft;
    el.replaceChildren(...(hand.draft ? [h('div', 'cards', ...hand.cards), hand.again ?? ''] : []));
  }

  function lay(dealt: Hand): void {
    if (ctx.room?.solo !== true) {
      solo.hidden = true;
      row(dealt, rows[hands.indexOf(dealt)]);
      return;
    }
    const people = 1 + ctx.guestPlayers.length;
    const couch = people > 1;
    const { draft, cards, again } = mine;
    solo.hidden = hands.every((x) => !x.draft);
    for (const el of rows) el.hidden = true;
    solo.classList.toggle('is-couch', couch);
    if (couch) {
      // Only what changed is rebuilt: the other hand keeps its cards, and the animation of a card just taken.
      const here = columns.slice(0, people);
      for (const c of here) if (c.hand === dealt || !c.hand.draft) column(c);
      solo.dataset.count = String(people);
      if (solo.childElementCount !== people || here.some((c) => c.el.parentElement !== solo)) solo.replaceChildren(...here.map((c) => c.el));
      return;
    }
    solo.replaceChildren();
    if (draft) solo.append(h('header', '', h('h2', '', titleOf(draft)), h('p', '', lineOf(draft))), h('div', 'cards', ...cards), again ?? '');
  }

  return {
    solo,
    coop,
    guestCoops,
    get open() {
      return hands.some((x) => x.draft !== null);
    },
    get scope() {
      return solo.classList.contains('is-couch') ? columns[0].el : solo;
    },
    set(next, id = 0) {
      const hand = handOf(id);
      hand.deal(next, ctx.room?.solo !== true || ctx.guestPlayers.length > 0);
      lay(hand);
      if (next) ctx.sound(next.cards.some((c) => c.rarity === 'epic' || c.rarity === 'capstone') ? 'card-epic' : 'card');
      if (hand === mine) onChange();
    },
    clear() {
      for (const hand of hands) {
        hand.deal(null, true);
        lay(hand);
      }
    },
    pick: (index) => mine.pick(index),
    reroll: () => mine.reroll(),
    guest(id, action) {
      const theirs = handOf(id);
      if (theirs === mine) return;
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
