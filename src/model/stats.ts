// What the views derive from a block and its logs: progress, best sets, last week's entry, weekly totals.
import {estimateMax, LOG_KEY} from '../../program.js';
import {planItems} from './block';
import type {Block, BlockItem} from './block';
import {parseTime} from './format';
import type {Logs, SetLog, Session} from './logs';

/** Sets ticked out of sets prescribed (optional sets don't count). A rest or recovery day counts as one, ticked as a whole. */
export function dayProgress(block: Block, logs: Logs, w: number, d: number): {total: number; done: number} {
  const day = block.day(w, d), s = logs.session(w, d);
  if (day.type !== 'train') return {total: 1, done: s && s.done ? 1 : 0};
  let total = 0, done = 0;
  for (const ex of day.items)
    ex.sets.forEach((st, i) => {
      if (st.opt) return;
      total++;
      if (s && s.sets && s.sets[ex.id] && s.sets[ex.id][i] && s.sets[ex.id][i].done) done++;
    });
  if (s && s.done) done = total;
  return {total, done};
}

/** Ticked and prescribed sets across the training days of week w. */
export function weekProgress(block: Block, logs: Logs, w: number): {t: number; d: number} {
  let t = 0, d = 0;
  for (let i = 0; i < 7; i++) {
    if (block.day(w, i).type !== 'train') continue;
    const p = dayProgress(block, logs, w, i);
    t += p.total;
    d += p.done;
  }
  return {t, d};
}

export interface BestSet {
  w: number;
  r: number | '';
  rpe: number | '';
  ex: BlockItem;
  s: Session;
}

/** Heaviest ticked set in week w among the exercises that match, with the session it was logged in. */
export function bestFor(block: Block, logs: Logs, w: number, match: (ex: BlockItem) => boolean): BestSet | null {
  let best: BestSet | null = null;
  for (let d = 0; d < 7; d++) {
    const day = block.day(w, d), s = logs.session(w, d);
    if (day.type !== 'train' || !s) continue;
    for (const ex of day.items.filter(match))
      for (const x of Object.values((s.sets || {})[ex.id] || {})) {
        if (!x || !x.done) continue;
        const wt = parseFloat(x.w as string), r = parseFloat(x.r as string), rp = parseFloat(x.rpe as string);
        if (isNaN(wt)) continue;
        if (!best || wt > best.w) best = {w: wt, r: isNaN(r) ? '' : r, rpe: isNaN(rp) ? '' : rp, ex, s};
      }
  }
  return best;
}

/** Heaviest ticked set of a chart series in week w. */
export const bestSet = (block: Block, logs: Logs, w: number, name: string) => bestFor(block, logs, w, e => e.track === name);

/** The same exercise and set on the same weekday of the previous week, if anything but RPE was logged there. */
export function prevEntry(logs: Logs, w: number, d: number, ex: Pick<BlockItem, 'id' | 'fields'>, si: number): SetLog | null {
  if (w < 2) return null;
  const s = logs.session(w - 1, d);
  const x = s && ((s.sets || {})[ex.id] || {})[si];
  return x && ex.fields.some(f => f !== 'rpe' && x[LOG_KEY[f]]) ? x : null;
}

export interface WeekStats {
  total: number;
  done: number;
  pct: number;
  /** Load × reps over ticked sets with a numeric load and whole-number reps, rounded. */
  vol: number;
  dist: number;
  mins: number;
  /** Heaviest ticked set per chart series, or null. */
  top: Record<string, number | null>;
  /** Number check-in fields as numbers, scale fields as logged; null when not logged. */
  ck: Record<string, unknown>;
}

/** Everything the progress views need about one week, derived from logged data only. */
export function weekStats(block: Block, logs: Logs, w: number): WeekStats {
  const {t, d} = weekProgress(block, logs, w);
  let vol = 0, dist = 0, secs = 0;
  for (let i = 0; i < 7; i++) {
    const day = block.day(w, i), s = logs.session(w, i);
    if (day.type !== 'train' || !s) continue;
    for (const ex of day.items)
      for (const x of Object.values((s.sets || {})[ex.id] || {})) {
        if (!x || !x.done) continue;
        const kg = parseFloat(x.w as string), km = parseFloat(x.dist as string), sec = parseTime(x.time);
        if (!isNaN(kg) && /^\d+(\.\d+)?$/.test(String(x.r || '').trim())) vol += kg * parseFloat(x.r as string);
        if (!isNaN(km)) dist += km;
        if (sec) secs += sec;
      }
  }
  const top: Record<string, number | null> = {};
  for (const n of block.series) {
    const b = bestSet(block, logs, w, n);
    top[n] = b ? b.w : null;
  }
  const wl = logs.week(w) || {}, ck: Record<string, unknown> = {};
  for (const c of block.checkin) {
    if (c.type === 'number') {
      const v = parseFloat(wl[c.id] as string);
      ck[c.id] = isNaN(v) ? null : v;
    } else if (c.type === 'scale') ck[c.id] = wl[c.id] || null;
  }
  return {total: t, done: d, pct: t ? Math.round((d / t) * 100) : 0, vol: Math.round(vol), dist: +dist.toFixed(2),
    mins: Math.round(secs / 60), top, ck};
}

export interface MaxEstimate {
  /** The track name of the estimated exercise, else the reference value's name. */
  label: string;
  /** Heaviest ticked set over the estimate weeks, or null. */
  best: BestSet | null;
  /** Estimated max from that set's load and RPE, or null without an RPE. */
  estimate: number | null;
  /** Estimate minus the current reference value, or null when either is missing. */
  change: number | null;
}

/**
 * The max estimate card: for each reference value that some item estimates, the heaviest ticked set across the weeks
 * holding those items, and the max it implies through the plan's RPE table. null when the plan estimates nothing.
 */
export function maxEstimates(block: Block, logs: Logs): {weeks: number[]; rows: MaxEstimate[]} | null {
  const plan = block.plan, refs = plan.refs || {};
  const est = planItems(plan).filter(x => x.it.estimate);
  if (!est.length) return null;
  const weeks = [...new Set(est.map(x => x.w))].sort((a, b) => a - b);
  const rows = Object.keys(refs).filter(r => est.some(x => x.it.estimate === r)).map(ref => {
    let best: BestSet | null = null;
    for (const w of weeks) {
      const x = bestFor(block, logs, w, e => e.estimate === ref);
      if (x && (!best || x.w > best.w)) best = x;
    }
    const estimate = best && best.rpe !== '' ? estimateMax(best.w, best.rpe, plan) : null;
    const v = refs[ref].value;
    return {label: est.find(x => x.it.estimate === ref)!.it.track || refs[ref].name, best, estimate,
      change: estimate != null && typeof v === 'number' ? estimate - v : null};
  });
  return {weeks, rows};
}
