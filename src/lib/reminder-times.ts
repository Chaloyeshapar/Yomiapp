import type { Reminder, Repeat } from './types';

const DAY = 86_400_000;

/** The time of the n-th occurrence (0 is the first), on the same wall-clock time in local time. */
export function occurrence(anchor: number, repeat: Repeat, n: number): number {
  const d = new Date(anchor);
  const [y, m, day, h, min] = [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];
  switch (repeat) {
    case 'daily':
      return new Date(y, m, day + n, h, min).getTime();
    case 'weekly':
      return new Date(y, m, day + 7 * n, h, min).getTime();
    case 'monthly': {
      const month = m + n;
      const year = y + Math.floor(month / 12);
      const target = ((month % 12) + 12) % 12;
      // 31 January repeats on 28 February, then on 31 March again: shorter months do not shift it.
      const lastDay = new Date(year, target + 1, 0).getDate();
      return new Date(year, target, Math.min(day, lastDay), h, min).getTime();
    }
    default:
      return anchor;
  }
}

/** The first occurrence strictly after `after`. */
function firstAfter(anchor: number, repeat: Repeat, after: number): number {
  if (repeat === 'none') return anchor;
  const guess =
    repeat === 'daily' ? (after - anchor) / DAY : repeat === 'weekly' ? (after - anchor) / (7 * DAY) : (after - anchor) / (30 * DAY);
  let n = Math.max(0, Math.floor(guess) - 2);
  while (occurrence(anchor, repeat, n) <= after) n++;
  return occurrence(anchor, repeat, n);
}

/** When the reminder is next due, which can be in the past. `null` once it is finished. */
export function nextDue(reminder: Reminder): number | null {
  if (reminder.repeat === 'none') return reminder.done ? null : reminder.at;
  return firstAfter(reminder.at, reminder.repeat, reminder.lastDone ?? Number.NEGATIVE_INFINITY);
}

/** Times still to come, soonest first, for scheduling notifications. */
export function upcomingTimes(reminder: Reminder, now: number, limit: number): number[] {
  if (reminder.repeat === 'none') return !reminder.done && reminder.at > now ? [reminder.at] : [];
  const out: number[] = [];
  let after = Math.max(now, reminder.lastDone ?? Number.NEGATIVE_INFINITY);
  while (out.length < limit) {
    after = firstAfter(reminder.at, reminder.repeat, after);
    out.push(after);
  }
  return out;
}

/** Ticks a reminder off: a one-off is finished, a repeating one moves on to its next time. */
export function complete(reminder: Reminder): Reminder {
  if (reminder.repeat === 'none') return { ...reminder, done: true };
  return { ...reminder, lastDone: nextDue(reminder) ?? reminder.lastDone };
}

export type Bucket = 'overdue' | 'dueToday' | 'upcoming' | 'done';

export function bucketOf(reminder: Reminder, now: number): Bucket {
  const due = nextDue(reminder);
  if (due === null) return 'done';
  if (due < now) return 'overdue';
  const endOfToday = new Date(now);
  endOfToday.setHours(24, 0, 0, 0);
  return due < endOfToday.getTime() ? 'dueToday' : 'upcoming';
}

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "Today 9:00 AM", "Tomorrow 9:00 AM", "Mon, 14 Dec 9:00 AM". */
export function formatDue(time: number, now: number): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const diff = Math.round((day(time) - day(now)) / DAY);
  if (diff === 0) return `Today ${clock(time)}`;
  if (diff === 1) return `Tomorrow ${clock(time)}`;
  if (diff === -1) return `Yesterday ${clock(time)}`;
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  const date = new Date(time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${date} ${clock(time)}`;
}

export const REPEAT_LABELS: Record<Repeat, string> = { none: 'Once', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };
