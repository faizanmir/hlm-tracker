// The Week log tab: the plan's progress charts across the block, the main-lift table and the weekly check-in.
import type {ReactNode} from 'react';
import {dstr} from '../../program.js';
import type {Block} from '../model/block';
import {DAY_NAMES, dateOf} from '../model/dates';
import {fmt, fmtSet} from '../model/format';
import type {Logs, WeekLog as WeekDoc} from '../model/logs';
import type {WeekStats} from '../model/stats';
import {weekStats} from '../model/stats';
import {chartViews, metricValue, planViews} from '../model/views';
import {weekLiftTable} from '../model/weeklog';
import {BarChart, LineChart} from './Charts';
import {FieldForm} from './FieldForm';
import type {Records} from '../model/records';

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
  /** Records for the plan's record tracks; absent shows no records section. */
  records?: Records;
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
    <WeekBests {...p} />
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

/** The sets this week that beat every earlier set at their reps, for the plan's record tracks. */
function WeekBests({block, week: w, records}: WeekLogProps) {
  if (!records || !records.tracks.length) return null;
  const bests = [...records.newBest.values()].filter(r => r.blockId === block.id && r.week === w)
    .sort((a, b) => a.day - b.day || a.track.localeCompare(b.track) || a.reps - b.reps);
  return <div className="card" id="week-bests"><div className="eyebrow" style={{marginBottom: '8px'}}>New bests this week</div>
    {bests.length === 0 ? <p className="muted small">None yet.</p>
      : <ul className="bests">{bests.map(r => <li key={`${r.exId}-${r.day}-${r.si}`}>
        <b>{r.track} {fmt(r.load)} {r.units} × {r.reps}</b> <span className="muted small">{DAY_NAMES[r.day]}</span></li>)}</ul>}
  </div>;
}

function Checkin({block, week: w, checkin, actions}: WeekLogProps) {
  if (!block.checkin.length) return null;
  return <div className="card">
    <FieldForm fields={block.checkin} values={checkin || {}} inputId={id => `ck-${id}-${w}`} rateId={(id, n) => `rt-${id}-${n}`}
      set={(id, v) => actions.setCheckin(w, id, v)} commit={actions.commit} />
  </div>;
}
