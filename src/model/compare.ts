// The Compare tab's table: one row per metric, one cell per week, each with the change from the last week that has a value.
import type {Block} from './block';
import {fmt, fmtVol, scaleRange} from './format';
import type {WeekStats} from './stats';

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

/** A check-in value as a number; imported data may hold scale values as numeric strings. */
function num(v: unknown): number | null {
  if (typeof v === 'number') return v;
  return typeof v === 'string' && v.trim() !== '' && !isNaN(+v) ? +v : null;
}

/** Rows for every metric the block has, given the stats of weeks 1..n in order. */
export function compareRows(block: Block, stats: WeekStats[]): CompareRow[] {
  const U = ' ' + block.units;
  const rows = [row('Sets done', stats, x => (x.done ? x.pct : null), (v, x) => ({text: `${x.done}/${x.total}`, sub: v + '%'}), {noDelta: true})];
  if (block.has.volume) rows.push(row('Volume', stats, x => x.vol || null, v => ({text: fmtVol(v, block.units)}), {dfmt: d => fmtVol(d, block.units)}));
  if (block.has.distance) rows.push(row('Distance', stats, x => x.dist || null, v => ({text: fmt(v) + ' ' + block.distanceUnit}),
    {dfmt: d => fmt(+d.toFixed(2)) + ' ' + block.distanceUnit}));
  if (block.has.time) rows.push(row('Time', stats, x => x.mins || null, v => ({text: v + ' min'}), {dfmt: d => d + ' min'}));
  for (const n of block.series) rows.push(row(n + ' top set', stats, x => x.top[n], v => ({text: fmt(v) + U}), {dfmt: d => fmt(d) + U}));
  for (const f of block.checkin.filter(c => c.type === 'number')) {
    const u = f.unit ? ' ' + f.unit : '';
    rows.push(row(f.label, stats, x => num(x.ck[f.id]), v => ({text: fmt(v) + u}), {neutral: true, dfmt: d => fmt(+d.toFixed(1)) + u}));
  }
  for (const f of block.checkin.filter(c => c.type === 'scale')) {
    rows.push(row(f.label, stats, x => num(x.ck[f.id]), v => ({text: v + '/' + scaleRange(f)[1]})));
  }
  return rows;
}
