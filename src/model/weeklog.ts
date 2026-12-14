// The Week log tab's derived content: the praise card and the main-lift table.
import type {ExtraField} from '../../program.js';
import type {Block} from './block';
import {seriesTarget} from './block';
import {fmt, fmtVol} from './format';
import type {Logs} from './logs';
import {extraVal} from './logs';
import type {BestSet} from './stats';
import {bestSet, weekStats} from './stats';

/**
 * An encouraging summary built only from what was logged: no praise for work that isn't there.
 * todayWeek is today's week in the block, to tell a week that hasn't started from one that was skipped.
 */
export function weekPraise(block: Block, logs: Logs, w: number, todayWeek: number): {big: string; lines: string[]} {
  const st = weekStats(block, logs, w), k = block.wk(w);
  if (!st.done) {
    return todayWeek < w ? {big: `Week ${w} hasn't started yet.`, lines: []}
      : {big: 'Nothing logged for this week yet.', lines: ['Fill in your sets on the Train tab and this card adds them up.']};
  }
  const lines: string[] = [];
  const big = st.done >= st.total ? `All ${st.total} sets done. A complete week.`
    : st.pct >= 75 ? `${st.done} of ${st.total} sets done. Solid week.`
      : `${st.done} sets done this week. Every one counts toward week ${block.weeks}.`;
  if (k.deload) lines.push('Deload respected. Recovery is part of the training.');
  if (st.vol) lines.push(`You moved ${fmtVol(st.vol, block.units)} in total.`);
  if (st.dist) lines.push(`You covered ${fmt(st.dist)} ${block.distanceUnit}.`);
  const pv = w > 1 ? weekStats(block, logs, w - 1) : null;
  if (pv && pv.vol && st.vol > pv.vol && !k.deload && !block.wk(w - 1).deload) {
    lines.push(`That's ${Math.round((st.vol / pv.vol - 1) * 100)}% more volume than week ${w - 1}.`);
  }
  if (pv) {
    for (const n of block.series) {
      const a = st.top[n], b = pv.top[n];
      if (a != null && b != null && a > b) lines.push(`${n} top set up ${fmt(a - b)} ${block.units} on last week.`);
    }
  }
  const logged = block.checkin.filter(c => c.type !== 'text');
  if (logged.length && logged.every(c => st.ck[c.id] != null)) lines.push('Recovery fully logged. That keeps the plan honest.');
  return {big, lines};
}

export interface LiftRow {
  series: string;
  /** Day index of the series' top set this week. */
  day: number;
  /** Top-set target, or null on a singles day. */
  target: number | null;
  best: BestSet | null;
  /** Value of each extra field for the best set's exercise, '' when not logged. */
  extras: string[];
}

/**
 * The week's main lifts: one row per chart series with a target this week, and a column for each extra field
 * (bar speed, notes…) of the tracked exercises, in the order they first appear.
 */
export function weekLiftTable(block: Block, logs: Logs, w: number): {extraFields: ExtraField[]; rows: LiftRow[]} {
  const extraFields: ExtraField[] = [];
  for (let d = 0; d < 7; d++) {
    const day = block.day(w, d);
    if (day.type !== 'train') continue;
    for (const e of day.items) if (e.track) for (const f of e.extra) if (!extraFields.some(x => x.id === f.id)) extraFields.push(f);
  }
  const rows: LiftRow[] = [];
  for (const series of block.series) {
    const t = seriesTarget(block, w, series);
    if (!t) continue;
    const best = bestSet(block, logs, w, series);
    rows.push({series, day: t.d, target: t.load, best, extras: extraFields.map(f => (best ? extraVal(best.s, best.ex.id, f.id) : ''))});
  }
  return {extraFields, rows};
}
