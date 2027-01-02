/**
 * The "What's new" list on the title screen: only changes a player would notice while playing.
 * New lines go at the very top, under the day they go live. Never delete a line: what somebody has read is remembered
 * as a number of lines, so rewording is fine and removing is not.
 */
export interface NewsDay {
  /** Year-month-day, Pacific time. */
  date: string;
  changes: string[];
}

export const NEWS: readonly NewsDay[] = [
  {
    date: '2027-01-02',
    changes: [
      'In a crowd, attack warnings that can\'t hit you go quiet, so the ones that can stand out. Poison is now a murky, bubbling puddle, and the hawk leaves real feathers stuck in the ground. Both still hurt.',
      'Vesper\'s wings beat smoothly. They no longer flicker when you start, stop or change speed.'
    ]
  },
  {
    date: '2027-01-01',
    changes: [
      'In co-op, upgrade cards stack above your right thumb. With a controller, press up, right or down to take one, left to reroll. It works the same at one computer and online.',
      'Choosing animals together is simpler: everybody has one seat, whether they are beside you or online.',
      'Three or four can play at one computer. Pick Play together here, then add players in the lobby. Players 3 and 4 need a controller each.',
      'The game has a new name: Stardust Stampede. Same link, same farm, and your progress is where you left it.',
      'Playing Vesper with Rake, bosses show how many bleeds they have. With Exsanguinate, Skill glows red when it is time to dive.'
    ]
  },
  {
    date: '2026-12-31',
    changes: [
      'Opened from a home screen icon, the title screen has a Refresh button. It says Update when a new version is ready.',
      'Two at one computer each have their own experience bar, under their health.',
      'Choosing animals together is clearer: both picks light up with your names, and you can read about both at once.',
      'On iPad, the clock no longer covers the top of the game, and every screen fits when you hold it upright.',
      'Held upright, enemies walk in from beyond the edge instead of appearing in front of you.',
      'Online, when the connection stalls and enemies stand still, the game says so and reconnects sooner.',
      'Online rooms now start with everyone on one screen. The host can still let friends roam free, in the lobby.',
      'The mouse cursor is a bright target in your animal\'s colour, so you can find it in a fight.',
      'With a mouse, Auto attack now aims at the nearest enemy too. Turn it on in Settings.',
      'On a phone with a controller, the thumb buttons leave as soon as you use a stick or attack.'
    ]
  },
  {
    date: '2026-12-30',
    changes: ['The first farm is gentler on Night 1, alone or with friends. Everything after it is as mean as ever.']
  },
  {
    date: '2026-12-28',
    changes: [
      'Two of you at one computer can join an online room together.',
      'A host can keep everyone on one screen, or let them roam.',
      'Two can play at one computer, each with their own name, stardust and Silo. Pick Play together here.',
      'On phones, friends are small portraits in a ring of health, so four players fit.',
      'Phones stay in full screen, and double taps no longer zoom the page.',
      'Enemy warnings are easier to read. Bright means about to land.',
      'Your animal and the enemies stay visible when everything goes off at once.',
      'If the host loses their connection, the room waits ten minutes for them.'
    ]
  },
  {
    date: '2026-12-27',
    changes: [
      'You can play on phones and tablets, with touch controls.',
      'The whole game was rebuilt: four animals, three stages, three bosses, and online rooms for four.'
    ]
  }
];

const SEEN_KEY = 'starbuds.news';
const TOTAL = NEWS.reduce((n, day) => n + day.changes.length, 0);

/**
 * How many lines from the top are new to this player. With nothing remembered, somebody who has played before gets
 * the latest day, and a newcomer gets none: they have nothing to compare it with.
 */
export function countUnread(seen: number | null, playedBefore: boolean, news = NEWS): number {
  const total = news.reduce((n, day) => n + day.changes.length, 0);
  if (seen === null) return playedBefore ? news[0]?.changes.length ?? 0 : 0;
  return Math.max(0, total - seen);
}

function readSeen(): number | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
  } catch {
    return null;
  }
}

export function markNewsRead(): void {
  try {
    localStorage.setItem(SEEN_KEY, String(TOTAL));
  } catch {
    // The dot comes back next visit. Harmless.
  }
}

export function unreadNews(playedBefore: boolean): number {
  const seen = readSeen();
  // From here on a newcomer does have something to compare with.
  if (seen === null && !playedBefore) markNewsRead();
  return countUnread(seen, playedBefore);
}

/** "31 December 2026", the same day everywhere. */
export const newsDate = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
