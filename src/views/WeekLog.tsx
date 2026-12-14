// The Week log tab: the plan's progress charts across the block, the main-lift table and the weekly check-in.
import type {ReactNode} from 'react';
import type {CheckinField} from '../../program.js';
import {dstr} from '../../program.js';
import type {Block} from '../model/block';
import {DAY_NAMES, dateOf} from '../model/dates';
import {fmt, fmtSet, scaleRange} from '../model/format';
import type {Logs, WeekLog as WeekDoc} from '../model/logs';
import type {WeekStats} from '../model/stats';
import {weekStats} from '../model/stats';
import {chartViews, metricValue, planViews} from '../model/views';
import {weekLiftTable} from '../model/weeklog';
import {BarChart, LineChart} from './Charts';
import {DraftField} from './DraftField';

export interface WeekLogActions {
  /** Store one check-in value for week w; null clears it. */
  setCheckin(w: number, id: string, value: string | number | null): void;
  /** A typed check-in field lost focus: redraw what depends on it. */
  commit(): void;
}
export interface WeekLogProps {
  block: Block;
  logs: Logs;
  week: number;
  /** The week's check-in document, or undefined when nothing is logged. */
  checkin: WeekDoc | undefined;
  actions: WeekLogActions;
}

export function WeekLog(p: WeekLogProps) {
  const {block, week: w} = p, k = block.wk(w);
  const range = `${DAY_NAMES[0]} ${dstr(dateOf(block.start, w, 0))} – ${DAY_NAMES[6]} ${dstr(dateOf(block.start, w, 6))}`;
  return <>
    <div className="head"><div className="eyebrow">{range}<span className="chip">{k.label}</span></div>
      <h2>Week {w} log</h2>
      {block.series.length > 0 && <p className="rule">Main lifts fill in from the heaviest ticked set of each session.</p>}</div>
    <Progress {...p} />
    <LiftTable {...p} />
    <Checkin {...p} />
  </>;
}

function Progress({block, logs, week}: WeekLogProps) {
  const st: WeekStats[] = Array.from({length: block.weeks}, (_, i) => weekStats(block, logs, i + 1));
  const common = {weeks: block.weeks, selected: week};
  const charts = chartViews(block, planViews(block));
  return <>
    {charts.length > 0 && <div className="card"><h3>Block progress</h3><div className="charts">
      {charts.map((c, i) => <Chart key={i} title={c.title}>{c.type === 'bar'
        // A week with nothing logged has no bar.
        ? <BarChart {...common} vals={st.map(x => metricValue(c.metric, x) ?? 0)} fmtY={c.fmt} fmtV={c.fmt} />
        : <LineChart {...common} fmtY={v => v} fixed={c.range}
          series={c.lines.map(l => ({name: l.name, color: l.color, vals: st.map(x => metricValue(l.metric, x))}))} />}
      </Chart>)}
    </div></div>}
  </>;
}

function Chart({title, children}: {title: string; children: ReactNode}) {
  return <div className="chart"><div className="eyebrow">{title}</div>{children}</div>;
}

function LiftTable({block, logs, week}: WeekLogProps) {
  const t = weekLiftTable(block, logs, week);
  if (!t.rows.length) return null;
  return <div className="card tbl"><table>
    <thead><tr><th>Lift</th><th className="num">Best set</th>{t.extraFields.map(f => <th key={f.id}>{f.label}</th>)}</tr></thead>
    <tbody>{t.rows.map(r => <tr key={r.series}>
      <td>{r.series} ({DAY_NAMES[r.day]})</td>
      <td className="num">{fmtSet(r.best)}</td>{r.extras.map((v, i) => <td key={i}>{v || '–'}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

function Checkin({block, week: w, checkin, actions}: WeekLogProps) {
  if (!block.checkin.length) return null;
  const wl: Record<string, unknown> = checkin || {};
  const shown = (id: string) => (wl[id] == null ? '' : String(wl[id]));
  const top = block.checkin.filter(c => c.type !== 'text');
  return <div className="card">
    {top.length > 0 && <div className="grid2">{top.map(c => c.type === 'scale'
      ? <Rate key={c.id} c={c} value={wl[c.id]} onPick={n => actions.setCheckin(w, c.id, wl[c.id] === n ? null : n)} />
      : <label className="f" htmlFor={`ck-${c.id}-${w}`} key={c.id}>{c.label}{c.unit ? ` (${c.unit})` : ''}
        <DraftField inputMode="decimal" id={`ck-${c.id}-${w}`} stored={shown(c.id)} onType={v => actions.setCheckin(w, c.id, v)} onCommit={actions.commit} />
      </label>)}</div>}
    {block.checkin.filter(c => c.type === 'text').map(c => <label className="f" htmlFor={`ck-${c.id}-${w}`} style={{marginTop: '10px'}} key={c.id}>{c.label}
      <DraftField multiline id={`ck-${c.id}-${w}`} stored={shown(c.id)} onType={v => actions.setCheckin(w, c.id, v)} onCommit={actions.commit} />
    </label>)}
  </div>;
}

/** A 1–5 (or the field's range) picker; tapping the chosen number again clears it. */
function Rate({c, value, onPick}: {c: CheckinField; value: unknown; onPick(n: number): void}) {
  const [lo, hi] = scaleRange(c), ns: number[] = [];
  for (let n = lo; n <= hi; n++) ns.push(n);
  return <label className="f">{c.label}<div className="rate" role="group" aria-label={c.label}>
    {ns.map(n => <button key={n} id={`rt-${c.id}-${n}`} aria-pressed={value === n} onClick={() => onPick(n)}>{n}</button>)}
  </div></label>;
}
