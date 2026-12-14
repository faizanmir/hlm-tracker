// Numbers and times as the app shows them.

/** A number with at most two decimals and no trailing zeros; anything else unchanged. */
export function fmt<T>(n: number | T): string | T {
  return typeof n === 'number' ? String(+n.toFixed(2)) : n;
}

/** "1:05:00" or "25:30" → seconds; a plain number is minutes. null when it can't be read. */
export function parseTime(v: unknown): number | null {
  const t = String(v ?? '').trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t) * 60);
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(t);
  return m ? +(m[1] || 0) * 3600 + +m[2] * 60 + +m[3] : null;
}

/** Seconds → "m:ss", or "h:mm:ss" from an hour up. */
export function fmtTime(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

/** Low and high end of a scale check-in field; 1 to 5 unless the plan says otherwise. */
export function scaleRange(c: {min?: number; max?: number}): [number, number] {
  return [c.min ?? 1, c.max ?? 5];
}

/** A logged set as "100 × 5 @ 8", without the RPE when none was logged; "–" when there is no set. */
export function fmtSet(b: {w: number; r: number | ''; rpe: number | ''} | null): string {
  return b ? `${fmt(b.w)} × ${b.r}${b.rpe !== '' ? ' @ ' + b.rpe : ''}` : '–';
}

/** A training volume: tonnes above 1000 kg ("12.3 t"), else the number and the plan's units. */
export function fmtVol(v: number, units: string): string {
  return units === 'kg' && v >= 1000 ? (v / 1000).toFixed(1) + ' t' : v + ' ' + units;
}
