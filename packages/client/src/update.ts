/** An icon on the home screen opens the game without a browser around it, so nothing there can load a newer version. */

const ANSWER_MS = 8000;

/** The page as the server has it now. Throws when there is no connection, or the server is restarting. */
async function latestPage(): Promise<string> {
  const answer = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) });
  if (!answer.ok) throw new Error(`The server answered ${answer.status}`);
  return answer.text();
}

/** Every build names its script differently, so a page that no longer mentions ours is a newer one. */
export const isNewer = (page: string, script: string | null): boolean => !!script && page.includes('<script') && !page.includes(`"${script}"`);

export async function updateReady(): Promise<boolean> {
  try {
    return isNewer(await latestPage(), document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null);
  } catch {
    return false;
  }
}

/** False when the server cannot be reached: reloading then would swap the game for an error page with no way back. */
export async function refreshPage(): Promise<boolean> {
  try {
    await latestPage();
  } catch {
    return false;
  }
  location.reload();
  return true;
}
