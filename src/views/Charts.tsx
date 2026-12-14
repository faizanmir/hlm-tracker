// Small SVG charts with one slot per week of the block. The selected week is drawn in the accent colour.
import {Fragment} from 'react';
import {bars, CHART, line, lineRange, valueY, weekX} from '../model/charts';

const C = CHART;
type Vals = (number | null | undefined)[];
export interface LineSeries { name: string; color: string; vals: Vals }

/** Gridlines at lo and hi with their labels, and a W1..Wn label under each slot. */
function Frame({lo, hi, weeks, fmtY}: {lo: number; hi: number; weeks: number; fmtY: (v: number) => string | number}) {
  return <>
    {[lo, hi].map((v, i) => {
      const y = valueY(v, lo, hi);
      return <Fragment key={i}>
        <line x1={C.padLeft} x2={C.width - C.padRight} y1={y} y2={y} style={{stroke: 'var(--line)'}} />
        <text x={C.padLeft - 4} y={y + 3} textAnchor="end" fontSize="9" style={{fill: 'var(--muted)'}}>{fmtY(v)}</text>
      </Fragment>;
    })}
    {Array.from({length: weeks}, (_, i) => (
      <text key={'w' + i} x={weekX(i + 1, weeks)} y={C.height - 4} textAnchor="middle" fontSize="9" style={{fill: 'var(--muted)'}}>W{i + 1}</text>
    ))}
  </>;
}

export function BarChart({vals, weeks, selected, fmtY, fmtV}: {
  vals: Vals; weeks: number; selected: number; fmtY: (v: number) => string | number; fmtV: (v: number) => string | number;
}) {
  const b = bars(vals, weeks);
  return <svg viewBox={`0 0 ${C.width} ${C.height}`} role="img">
    <Frame lo={0} hi={b.hi} weeks={weeks} fmtY={fmtY} />
    {b.bars.map(r => <Fragment key={r.week}>
      <rect x={r.x} y={r.y} width={r.width} height={r.height} rx="2"
        style={{fill: r.week === selected ? 'var(--accent)' : 'var(--sunk)', stroke: 'var(--line)'}} />
      {r.week === selected && <text x={weekX(r.week, weeks)} y={r.y - 3} textAnchor="middle" fontSize="9.5" fontWeight="600"
        style={{fill: 'var(--ink)'}}>{fmtV(r.value)}</text>}
    </Fragment>)}
  </svg>;
}

/** Lines across the weeks with a value; a fixed range keeps scales like 1–5 comparable. */
export function LineChart({series, weeks, selected, fmtY, fixed}: {
  series: LineSeries[]; weeks: number; selected: number; fmtY: (v: number) => string | number; fixed?: [number, number];
}) {
  const range = lineRange(series.flatMap(s => s.vals), fixed);
  if (!range) return <p className="note">Nothing logged yet.</p>;
  const [lo, hi] = range;
  return <>
    <svg viewBox={`0 0 ${C.width} ${C.height}`} role="img">
      <Frame lo={lo} hi={hi} weeks={weeks} fmtY={fmtY} />
      <line x1={weekX(selected, weeks)} x2={weekX(selected, weeks)} y1={C.padTop - 6} y2={C.height - C.padBottom}
        style={{stroke: 'var(--accent)', strokeDasharray: '2 3'}} />
      {series.map((s, i) => {
        const l = line(s.vals, weeks, lo, hi);
        return <Fragment key={i}>
          <path d={l.path} fill="none" style={{stroke: s.color}} strokeWidth="2" strokeLinejoin="round" />
          {l.points.map(p => <circle key={p.week} cx={p.x} cy={p.y} r={p.week === selected ? 3.5 : 2.2} style={{fill: s.color}}>
            <title>{`W${p.week} ${s.name}: ${p.value}`}</title></circle>)}
        </Fragment>;
      })}
    </svg>
    {series.length > 1 && <div className="legend">{series.map((s, i) => <span key={i}><i style={{background: s.color}}></i>{s.name}</span>)}</div>}
  </>;
}
