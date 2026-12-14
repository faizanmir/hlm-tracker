// Geometry of the small week-by-week charts: one slot per week of the block, drawn into a fixed viewBox.
export const CHART = {width: 330, height: 120, padLeft: 30, padRight: 8, padTop: 14, padBottom: 18} as const;
const C = CHART;

/** Centre x of week w (1-based) in a block of the given length. */
export function weekX(w: number, weeks: number): number {
  return C.padLeft + ((w - 0.5) * (C.width - C.padLeft - C.padRight)) / weeks;
}

/** y of value v on an axis from lo (bottom) to hi (top); a flat axis puts everything in the middle. */
export function valueY(v: number, lo: number, hi: number): number {
  return C.padTop + (C.height - C.padTop - C.padBottom) * (1 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

export interface Bar { week: number; value: number; x: number; y: number; width: number; height: number }

/** Bars from zero for each week with a non-zero value; the axis runs from 0 to the largest value, at least 1. */
export function bars(vals: (number | null | undefined)[], weeks: number): {hi: number; bars: Bar[]} {
  const hi = Math.max(1, ...vals.map(v => v || 0));
  const width = ((C.width - C.padLeft - C.padRight) / weeks) * 0.6;
  const out: Bar[] = [];
  vals.forEach((v, i) => {
    if (!v) return;
    const y = valueY(v, 0, hi);
    out.push({week: i + 1, value: v, x: weekX(i + 1, weeks) - width / 2, y, width, height: C.height - C.padBottom - y});
  });
  return {hi, bars: out};
}

/**
 * Axis range for line charts: the fixed range when given, else the data's range padded by 15% (at least 1) and rounded
 * outwards to whole numbers. null when nothing is logged.
 */
export function lineRange(all: (number | null | undefined)[], fixed?: [number, number]): [number, number] | null {
  const vals = all.filter((v): v is number => v != null);
  if (!vals.length) return null;
  if (fixed) return fixed;
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(1, (hi - lo) * 0.15);
  return [Math.floor(lo - pad), Math.ceil(hi + pad)];
}

export interface LinePoint { week: number; value: number; x: number; y: number }

/** Points for the weeks with a value, and an SVG path that breaks at weeks without one. */
export function line(vals: (number | null | undefined)[], weeks: number, lo: number, hi: number): {path: string; points: LinePoint[]} {
  const pts = vals.map((v, i) => (v == null ? null : {week: i + 1, value: v, x: weekX(i + 1, weeks), y: valueY(v, lo, hi)}));
  const path = pts.reduce((a, p, i) => (p ? a + (a && pts[i - 1] ? ' L' : ' M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1) : a), '');
  return {path, points: pts.filter((p): p is LinePoint => p != null)};
}
