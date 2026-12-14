// The Week log tab's main-lift table, built only from what was logged.
import type {ExtraField} from '../../program.js';
import type {Block} from './block';
import {seriesDay} from './block';
import type {Logs} from './logs';
import {extraVal} from './logs';
import type {BestSet} from './stats';
import {bestSet} from './stats';

export interface LiftRow {
  series: string;
  /** Day index of the series' first session this week. */
  day: number;
  best: BestSet | null;
  /** Value of each extra field for the best set's exercise, '' when not logged. */
  extras: string[];
}

/**
 * The week's main lifts: one row per chart series trained this week, with its heaviest ticked set, and a column for each extra field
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
    const day = seriesDay(block, w, series);
    if (day == null) continue;
    const best = bestSet(block, logs, w, series);
    rows.push({series, day, best, extras: extraFields.map(f => (best ? extraVal(best.s, best.ex.id, f.id) : ''))});
  }
  return {extraFields, rows};
}
