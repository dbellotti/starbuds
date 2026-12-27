export type Direction = 'up' | 'down' | 'left' | 'right';

/** Elements that use left/right themselves: sliders and pickers. */
const adjusters = new WeakMap<Element, (step: -1 | 1) => void>();
export const setAdjust = (el: Element, fn: (step: -1 | 1) => void): void => void adjusters.set(el, fn);

export const isTextField = (el: Element | null): el is HTMLInputElement => el instanceof HTMLInputElement;

const FOCUSABLE = '[data-f]:not(:disabled)';

/** Marks an element as reachable by keyboard and gamepad. */
export function focusable<T extends HTMLElement>(el: T): T {
  el.dataset.f = '';
  if (el.tabIndex < 0) el.tabIndex = 0;
  return el;
}

function visible(scope: HTMLElement): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

export function focusFirst(scope: HTMLElement): void {
  const preferred = [...scope.querySelectorAll<HTMLElement>('[data-first]:not(:disabled)')].find((el) => el.getClientRects().length > 0);
  (preferred ?? visible(scope)[0])?.focus({ preventScroll: true });
}

/** Spatial movement: nearest element in that direction, with sideways drift costing extra. True if something happened. */
export function move(scope: HTMLElement, dir: Direction): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !scope.contains(active) || !active.matches(FOCUSABLE)) {
    focusFirst(scope);
    return true;
  }
  const sideways = dir === 'left' || dir === 'right';
  if (sideways) {
    if (isTextField(active)) return false;
    const adjust = adjusters.get(active);
    if (adjust) {
      adjust(dir === 'left' ? -1 : 1);
      return true;
    }
  }
  const from = active.getBoundingClientRect();
  const sign = dir === 'left' || dir === 'up' ? -1 : 1;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of visible(scope)) {
    if (el === active) continue;
    const to = el.getBoundingClientRect();
    const ahead = sideways
      ? sign * (to.left + to.width / 2 - from.left - from.width / 2)
      : sign * (to.top + to.height / 2 - from.top - from.height / 2);
    // Something stacked above or below is not "to the left" just because its centre is.
    const overlap = sideways
      ? Math.min(from.right, to.right) - Math.max(from.left, to.left)
      : Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top);
    const size = sideways ? Math.min(from.width, to.width) : Math.min(from.height, to.height);
    if (ahead <= 3 || overlap > size * 0.5) continue;
    // Gap between the two boxes on the other axis; overlapping boxes count as aligned.
    const drift = sideways
      ? Math.max(0, to.top - from.bottom, from.top - to.bottom)
      : Math.max(0, to.left - from.right, from.left - to.right);
    // Leading edges line up better than centres: a wide button leads to the first of a row below it.
    const offset = sideways
      ? Math.min(Math.abs(to.top - from.top), Math.abs(to.top + to.height / 2 - from.top - from.height / 2))
      : Math.abs(to.left - from.left);
    const score = ahead + drift * 4 + offset * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best) return false;
  best.focus({ preventScroll: true });
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
