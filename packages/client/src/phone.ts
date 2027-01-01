/** Things only a phone needs, all of them best effort: iPhones refuse most of this outside an installed app. */

type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null };

/** A second tap this soon after the first is what browsers take for "zoom in here". */
const DOUBLE_TAP_MS = 400;
/** Pinches leave rounding dust behind. */
const ZOOMED = 1.02;

export const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Opened from an icon, so without the browser's own buttons. */
export const installed = (): boolean =>
  window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * An iPhone or iPad icon opens the page underneath the clock and battery, and blurs whatever is there. The blur stays
 * away from a solid bar that is fixed to the top edge, so there is one, and `.is-home` in base.css starts the game below it.
 */
export function clearStatusBar(): void {
  if ((navigator as Navigator & { standalone?: boolean }).standalone !== true) return;
  document.documentElement.classList.add('is-home');
  const bar = document.createElement('div');
  bar.className = 'status-bar';
  document.body.append(bar);
}

const canFullscreen = (): boolean => {
  const page = document.documentElement as WebkitElement;
  return typeof page.requestFullscreen === 'function' || typeof page.webkitRequestFullscreen === 'function';
};

/** The browser keeps its bars whatever we ask, and the only way out of them is an icon on the home screen. */
export const needsHomeScreen = (): boolean => isPhone() && !installed() && !canFullscreen();

/** Must be called from a tap. Hides the browser's bars and holds the screen sideways. */
function goFullscreen(): void {
  if (!isPhone() || installed() || !canFullscreen()) return;
  if (document.fullscreenElement ?? (document as WebkitDocument).webkitFullscreenElement) return;
  const page = document.documentElement as WebkitElement;
  if (typeof page.requestFullscreen !== 'function') {
    page.webkitRequestFullscreen?.();
    return;
  }
  page.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {});
}

const isInterface = (t: EventTarget | null): boolean => t instanceof Element && t.closest('button, a, input, label, [data-f]') !== null;
const isField = (t: EventTarget | null): boolean => t instanceof Element && t.closest('input, label') !== null;

/**
 * Keeps the page filling the screen. Browsers drop out of fullscreen whenever the player looks at another app, so
 * every tap asks again, and none of them zooms.
 */
export function holdScreen(): void {
  // Buttons go first: sharing and opening a page need the same tap's permission, and asking for fullscreen spends it.
  window.addEventListener('click', (e) => {
    if (!isField(e.target)) goFullscreen();
  });
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch' && !isInterface(e.target)) goFullscreen();
  });

  // Typing scrolls the page to make room for the keyboard, and iPhones leave it there.
  document.addEventListener('focusout', () => setTimeout(() => window.scrollTo(0, 0), 60));

  const zoomed = (): boolean => (window.visualViewport?.scale ?? 1) > ZOOMED;
  // Accessibility settings can zoom whatever we say. Then the page has to let go, or there is no way back out.
  window.visualViewport?.addEventListener('resize', () => document.documentElement.classList.toggle('is-zoomed', zoomed()));
  // Safari zooms on pinch and double tap whatever the viewport tag says.
  document.addEventListener('gesturestart', (e) => {
    if (!zoomed()) e.preventDefault();
  });
  let lastTap = -Infinity;
  document.addEventListener('touchend', (e) => {
    const quick = e.timeStamp - lastTap < DOUBLE_TAP_MS;
    lastTap = e.timeStamp;
    // Buttons need their clicks; touch-action keeps those from zooming.
    if (quick && e.cancelable && !zoomed() && !isInterface(e.target)) e.preventDefault();
  }, { passive: false });
}
