/** Things only a phone needs, all of them best effort: iPhones refuse most of this outside an installed app. */

export const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Must be called from a tap. Hides the browser's bars and holds the screen sideways. */
export function goFullscreen(): void {
  if (!isPhone() || document.fullscreenElement || typeof document.documentElement.requestFullscreen !== 'function') return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {});
}
