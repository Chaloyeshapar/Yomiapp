/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bucketOf, complete, formatDue, nextDue, occurrence, upcomingTimes } from '../src/lib/reminder-times';
import type { Reminder } from '../src/lib/types';

const at = (y: number, m: number, d: number, h = 9, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const make = (over: Partial<Reminder>): Reminder => ({ id: 'a', title: 'Call', at: at(2026, 12, 10), repeat: 'none', ...over });

test('a one-off reminder is due once, then finished when ticked', () => {
  const r = make({});
  assert.equal(nextDue(r), r.at);
  assert.equal(nextDue(complete(r)), null);
  assert.deepEqual(upcomingTimes(r, at(2026, 12, 9), 5), [r.at]);
  assert.deepEqual(upcomingTimes(r, at(2026, 12, 11), 5), []);
  assert.deepEqual(upcomingTimes(complete(r), at(2026, 12, 9), 5), []);
});

test('daily and weekly reminders keep the same time of day', () => {
  const daily = make({ repeat: 'daily' });
  assert.deepEqual(upcomingTimes(daily, at(2026, 12, 10, 9, 30), 3), [at(2026, 12, 11), at(2026, 12, 12), at(2026, 12, 13)]);
  const weekly = make({ repeat: 'weekly' });
  assert.deepEqual(upcomingTimes(weekly, at(2026, 12, 10, 10), 2), [at(2026, 12, 17), at(2026, 12, 24)]);
});

test('a monthly reminder on the 31st uses the last day of shorter months and then returns to the 31st', () => {
  const r = make({ repeat: 'monthly', at: at(2027, 1, 31) });
  assert.equal(occurrence(r.at, 'monthly', 1), at(2027, 2, 28));
  assert.equal(occurrence(r.at, 'monthly', 2), at(2027, 3, 31));
  assert.equal(occurrence(r.at, 'monthly', 13), at(2028, 2, 29));
});

test('ticking a repeating reminder moves it to its next time', () => {
  const r = make({ repeat: 'daily' });
  const once = complete(r);
  assert.equal(nextDue(once), at(2026, 12, 11));
  assert.equal(nextDue(complete(once)), at(2026, 12, 12));
  // An occurrence that was already ticked is never scheduled again.
  assert.deepEqual(upcomingTimes(once, at(2026, 12, 9), 2), [at(2026, 12, 11), at(2026, 12, 12)]);
});

test('a reminder created long ago still finds its next time quickly', () => {
  const r = make({ repeat: 'daily', at: at(2020, 1, 1) });
  assert.equal(nextDue(r), at(2020, 1, 1));
  const now = at(2026, 12, 10, 12);
  assert.deepEqual(upcomingTimes(r, now, 1), [at(2026, 12, 11)]);
});

test('sorts reminders into overdue, today, upcoming and done', () => {
  const now = at(2026, 12, 10, 12);
  assert.equal(bucketOf(make({ at: at(2026, 12, 10, 8) }), now), 'overdue');
  assert.equal(bucketOf(make({ at: at(2026, 12, 10, 18) }), now), 'dueToday');
  assert.equal(bucketOf(make({ at: at(2026, 12, 11, 8) }), now), 'upcoming');
  assert.equal(bucketOf(make({ done: true }), now), 'done');
});

test('writes dates the way people say them', () => {
  const now = at(2026, 12, 10, 12);
  assert.match(formatDue(at(2026, 12, 10, 18), now), /^Today /);
  assert.match(formatDue(at(2026, 12, 11, 9), now), /^Tomorrow /);
  assert.match(formatDue(at(2026, 12, 9, 9), now), /^Yesterday /);
  assert.match(formatDue(at(2027, 3, 4, 9), now), /2027/);
});
