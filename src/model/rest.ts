// The rest timer: started when a set is ticked, if the plan gives that set a rest time. Times are milliseconds from a
// clock the caller passes in, so nothing here reads the real time.

export interface Rest {
  /** When the rest started, in clock milliseconds. */
  startedAt: number;
  /** How long it lasts, in seconds; +30 s adds to it. */
  seconds: number;
  /** What it follows, e.g. "Bench Press · set 2". */
  after: string;
}

export const startRest = (now: number, seconds: number, after: string): Rest => ({startedAt: now, seconds, after});

/**
 * The rest with more (or, given a negative number, less) time. Added to a rest that is already over, the time counts
 * from now. The result never ends before now.
 */
export function addRestTime(r: Rest, seconds: number, now: number): Rest {
  const spent = Math.max(0, Math.floor((now - r.startedAt) / 1000));
  return {...r, seconds: Math.max(spent, Math.max(r.seconds, spent) + seconds)};
}

/** Whole seconds left, rounded up so the display shows 0:00 only once the rest is over. */
export const restLeft = (r: Rest, now: number) => Math.max(0, Math.ceil((r.startedAt + r.seconds * 1000 - now) / 1000));

/** Seconds as m:ss. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * The rest to start after a set changes, or null for none: only when the set goes from not done to done and the plan
 * gives it a rest time above zero.
 */
export function restAfterTick(wasDone: boolean, nowDone: boolean | undefined, seconds: number | null, after: string, now: number): Rest | null {
  if (wasDone || !nowDone || !seconds) return null;
  return startRest(now, seconds, after);
}
