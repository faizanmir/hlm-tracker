// The Compare tab's table: one row per metric, one cell per week, each with the change from the last week that has a value.
import type {Block} from './block';
import {fmt, fmtVol, scaleRange} from './format';
import type {WeekStats} from './stats';
import {metricValue, parseMetric} from './views';

export interface CompareCell {
  text: string;
  /** Smaller second part, e.g. the percentage under "12/15". */
  sub?: string;
  /** Change from the last week with a value; up marks an increase that counts as progress. */
  delta?: {text: string; up: boolean};
}
export interface CompareRow { label: string; cells: (CompareCell | null)[] }

interface RowOptions {
  /** No change shown, e.g. for sets done. */
  noDelta?: boolean;
  /** An increase is not progress, e.g. bodyweight. */
  neutral?: boolean;
  /** Formats the size of a change; defaults to two decimals at most. */
  dfmt?: (d: number) => string;
}

function row(label: string, stats: WeekStats[], get: (x: WeekStats) => number | null | undefined,
  show: (v: number, x: WeekStats) => Omit<CompareCell, 'delta'>, opt: RowOptions = {}): CompareRow {
  let last: number | null = null;
  const cells = stats.map(x => {
    const v = get(x);
    if (v == null) return null;
    const cell: CompareCell = show(v, x);
    if (last != null && v !== last && !opt.noDelta) {
      const d = v - last, size = Math.abs(d);
      cell.delta = {text: (d > 0 ? '▲ +' : '▼ ') + (opt.dfmt ? opt.dfmt(size) : String(fmt(+size.toFixed(2)))), up: d > 0 && !opt.neutral};
    }
    last = v;
    return cell;
  });
  return {label, cells};
}

/** Rows for the plan's Compare metrics, given the stats of weeks 1..n in order. */
export function compareRows(block: Block, stats: WeekStats[], rows: {label: string; metric: string}[]): CompareRow[] {
  const U = ' ' + block.units;
  return rows.map(({label, metric}) => {
    const m = parseMetric(metric), get = (x: WeekStats) => metricValue(m, x);
    switch (m.kind) {
      case 'sets': return row(label, stats, get, (v, x) => ({text: `${x.done}/${x.total}`, sub: v + '%'}), {noDelta: true});
      case 'volume': return row(label, stats, get, v => ({text: fmtVol(v, block.units)}), {dfmt: d => fmtVol(d, block.units)});
      case 'distance': return row(label, stats, get, v => ({text: fmt(v) + ' ' + block.distanceUnit}), {dfmt: d => fmt(+d.toFixed(2)) + ' ' + block.distanceUnit});
      case 'time': return row(label, stats, get, v => ({text: v + ' min'}), {dfmt: d => d + ' min'});
      case 'top': return row(label, stats, get, v => ({text: fmt(v) + U}), {dfmt: d => fmt(d) + U});
      case 'checkin': {
        const f = block.checkin.find(c => c.id === m.id);
        if (f && f.type === 'scale') return row(label, stats, get, v => ({text: v + '/' + scaleRange(f)[1]}));
        const u = f && f.unit ? ' ' + f.unit : '';
        return row(label, stats, get, v => ({text: fmt(v) + u}), {neutral: true, dfmt: d => fmt(+d.toFixed(1)) + u});
      }
    }
  });
}
