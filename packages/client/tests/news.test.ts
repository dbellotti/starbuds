import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NEWS, countUnread, newsDate } from '../src/ui/news';

const day = (date: string, n: number): { date: string; changes: string[] } => ({ date, changes: Array.from({ length: n }, (_, i) => `${date} ${i}`) });
const news = [day('2026-02-02', 2), day('2026-02-01', 3)];

test('newcomers have nothing new, and returning players without a record get the latest day', () => {
  assert.equal(countUnread(null, false, news), 0);
  assert.equal(countUnread(null, true, news), 2);
});

test('only lines added since the last look are new, even on the same day', () => {
  assert.equal(countUnread(5, true, news), 0);
  assert.equal(countUnread(5, false, [day('2026-02-02', 3), news[1]]), 1);
  assert.equal(countUnread(5, true, [day('2026-02-03', 1), ...news]), 1);
  assert.equal(countUnread(9, true, news), 0);
});

test('the list is newest first, with one entry per real day and no empty days', () => {
  const dates = NEWS.map((d) => d.date);
  assert.deepEqual(dates, [...new Set(dates)].sort().reverse());
  for (const { date, changes } of NEWS) {
    assert.equal(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10), date);
    assert.ok(changes.length > 0);
  }
  assert.equal(newsDate('2026-12-31'), '31 December 2026');
});
