// The Week log tab: praise, progress charts across the block, the main-lift table and the weekly check-in.
import type {ReactNode} from 'react';
import type {CheckinField} from '../../program.js';
import {dstr} from '../../program.js';
import type {Block} from '../model/block';
import {phaseLabel} from '../model/block';
import {DAY_NAMES, dateOf} from '../model/dates';
import {fmt, fmtSet, fmtVol, scaleRange} from '../model/format';
import type {Logs, WeekLog as WeekDoc} from '../model/logs';
import type {WeekStats} from '../model/stats';
import {weekStats} from '../model/stats';
import {weekLiftTable, weekPraise} from '../model/weeklog';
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
  todayWeek: number;
  /** The week's check-in document, or undefined when nothing is logged. */
  checkin: WeekDoc | undefined;
  actions: WeekLogActions;
}

const SERIES_COLORS = ['var(--vol)', 'var(--int)', 'var(--test)', 'var(--accent)', 'var(--done)', 'var(--warn)', 'var(--ink)'];
const SCALE_COLORS = ['var(--accent)', 'var(--done)', 'var(--warn)', 'var(--vol)', 'var(--int)', 'var(--test)', 'var(--ink)'];

export function WeekLog(p: WeekLogProps) {
  const {block, week: w} = p, k = block.wk(w);
  const range = `${DAY_NAMES[0]} ${dstr(dateOf(block.start, w, 0))} – ${DAY_NAMES[6]} ${dstr(dateOf(block.start, w, 6))}`;
  return <>
    <div className={'head ph-' + k.ph}><div className="eyebrow">{range}<span className="chip">{phaseLabel(k)}</span></div>
      <h2>Week {w} log</h2>
      {block.series.length > 0 && <p className="rule">Main lifts fill in from the heaviest ticked set of each session.</p>}</div>
    <Progress {...p} />
    <LiftTable {...p} />
    <Checkin {...p} />
  </>;
}

function Progress({block, logs, week, todayWeek}: WeekLogProps) {
  const st: WeekStats[] = Array.from({length: block.weeks}, (_, i) => weekStats(block, logs, i + 1));
  const pr = weekPraise(block, logs, week, todayWeek);
  const vol = (v: number) => fmtVol(v, block.units), n = (v: number) => fmt(v), same = (v: number) => v;
  const common = {weeks: block.weeks, selected: week};
  const scaleGroups: {range: [number, number]; fields: CheckinField[]}[] = [];
  for (const c of block.checkin) {
    if (c.type !== 'scale') continue;
    const r = scaleRange(c), g = scaleGroups.find(x => x.range.join('–') === r.join('–'));
    if (g) g.fields.push(c); else scaleGroups.push({range: r, fields: [c]});
  }
  return <>
    <div className="card praise"><p className="big">{pr.big}</p>{pr.lines.length > 0 && <ul>{pr.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}</div>
    <div className="card"><h3>Block progress</h3><div className="charts">
      <Chart title="Sets done"><BarChart {...common} vals={st.map(x => (x.done ? x.pct : 0))} fmtY={v => v + '%'} fmtV={v => v + '%'} /></Chart>
      {block.has.volume && <Chart title={`Volume (${block.units} × reps)`}><BarChart {...common} vals={st.map(x => x.vol)} fmtY={vol} fmtV={vol} /></Chart>}
      {block.has.distance && <Chart title={`Distance (${block.distanceUnit})`}><BarChart {...common} vals={st.map(x => x.dist)} fmtY={n} fmtV={n} /></Chart>}
      {block.has.time && <Chart title="Time (min)"><BarChart {...common} vals={st.map(x => x.mins)} fmtY={same} fmtV={same} /></Chart>}
      {block.series.length > 0 && <Chart title={`Top set per main lift (${block.units})`}>
        <LineChart {...common} fmtY={same} series={block.series.map((s, i) => ({name: s, color: SERIES_COLORS[i % SERIES_COLORS.length], vals: st.map(x => x.top[s])}))} />
      </Chart>}
      {block.checkin.filter(c => c.type === 'number').map(f => <Chart key={f.id} title={f.label + (f.unit ? ` (${f.unit})` : '')}>
        <LineChart {...common} fmtY={same} series={[{name: f.label, color: 'var(--ink)', vals: st.map(x => x.ck[f.id] as number | null)}]} />
      </Chart>)}
      {scaleGroups.map(g => <Chart key={g.range.join('–')} title={`Recovery markers (${g.range.join('–')})`}>
        <LineChart {...common} fmtY={same} fixed={g.range}
          series={g.fields.map((f, i) => ({name: f.label, color: SCALE_COLORS[i % SCALE_COLORS.length], vals: st.map(x => x.ck[f.id] as number | null)}))} />
      </Chart>)}
    </div></div>
  </>;
}

function Chart({title, children}: {title: string; children: ReactNode}) {
  return <div className="chart"><div className="eyebrow">{title}</div>{children}</div>;
}

function LiftTable({block, logs, week}: WeekLogProps) {
  const t = weekLiftTable(block, logs, week);
  if (!t.rows.length) return null;
  return <div className="card tbl"><table>
    <thead><tr><th>Lift</th><th className="num">Target</th><th className="num">Done</th>{t.extraFields.map(f => <th key={f.id}>{f.label}</th>)}</tr></thead>
    <tbody>{t.rows.map(r => <tr key={r.series}>
      <td>{r.series} ({DAY_NAMES[r.day]})</td><td className="num">{r.target != null ? fmt(r.target) : 'Singles'}</td>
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
