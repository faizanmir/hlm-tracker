// Weeks and days of a block. A block starts on a Monday; week 1 day 0 is that Monday.

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const DAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const DAY_MS = 864e5;

/** Midnight at the start of the given moment's local day. */
export function startOfDay(now: Date): Date {
  const t = new Date(now);
  t.setHours(0, 0, 0, 0);
  return t;
}

/**
 * Week (1-based) and weekday (0 = Monday) of `today` within a block starting on `start`.
 * Before the block, week is 0 or negative; after it, larger than the block's weeks.
 */
export function weekDayOf(start: Date, today: Date): {w: number; d: number} {
  // Both are local midnights, so the gap is whole days give or take a daylight-saving hour: round, don't floor.
  const diff = Math.round((today.getTime() - start.getTime()) / DAY_MS);
  return {w: Math.floor(diff / 7) + 1, d: ((diff % 7) + 7) % 7};
}

/** Calendar date of week `w`, weekday `d` of a block starting on `start`. */
export function dateOf(start: Date, w: number, d: number): Date {
  const x = new Date(start);
  x.setDate(x.getDate() + (w - 1) * 7 + d);
  return x;
}
