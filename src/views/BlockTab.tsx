// The Block tab: week-by-week overview, reference values, max estimate, program upload and data tools.
import {useState} from 'react';
import {dstr} from '../../program.js';
import type {Ref} from '../../program.js';
import type {Block} from '../model/block';
import {seriesTarget} from '../model/block';
import {dateOf} from '../model/dates';
import {fmt, fmtSet} from '../model/format';
import type {Logs} from '../model/logs';
import {bestSet, maxEstimates, weekProgress} from '../model/stats';
import type {BadProgram} from './BadPrograms';
import {BadPrograms} from './BadPrograms';
import type {DataActions} from './DataCard';
import {DataCard} from './DataCard';
import type {UploadActions, UploadState} from './UploadCard';
import {UploadCard} from './UploadCard';

export interface BlockTabActions {
  /** Open week w on the Train tab. */
  goToWeek(w: number): void;
  /** A reference value as typed; called on every keystroke. */
  setRef(id: string, value: number): void;
  /** The lifter left a reference value input: redraw everything that depends on it. */
  commitRefs(): void;
}
export interface BlockTabProps {
  block: Block;
  logs: Logs;
  /** Week of today within the block (may be outside 1..weeks). */
  currentWeek: number;
  bad: BadProgram[];
  email: string;
  upload: UploadState;
  actions: BlockTabActions;
  uploadActions: UploadActions;
  dataActions: DataActions;
}

export function BlockTab(p: BlockTabProps) {
  const {block} = p;
  const refs = Object.entries(block.plan.refs || {});
  return <>
    <div className="head"><div className="eyebrow">{block.name} · starts Mon {dstr(block.start)} {block.start.getFullYear()}</div>
      <h2>{block.weeks}-week overview</h2></div>
    <BadPrograms bad={p.bad} />
    <Overview {...p} />
    {refs.length > 0 && <div className="card"><h3>Reference values</h3>
      <p className="note" style={{marginBottom: '10px'}}>Percentage loads in this plan are calculated from these. Rounded to {fmt(block.plan.rounding)} {block.units}.</p>
      <div className="grid2">{refs.map(([id, r]) => <RefInput key={id} id={id} r={r} units={block.units} actions={p.actions} />)}</div>
    </div>}
    <MaxEstimateCard block={block} logs={p.logs} />
    <UploadCard state={p.upload} actions={p.uploadActions} />
    <DataCard email={p.email} actions={p.dataActions} />
  </>;
}

function Overview({block, logs, currentWeek, actions}: BlockTabProps) {
  const weeks = Array.from({length: block.weeks}, (_, i) => i + 1);
  return <>
    <div className="card tbl"><table>
      <thead><tr><th>Wk</th><th>Dates</th><th>Phase</th><th>Scheme</th>{block.series.map(n => <th className="num" key={n}>{n}</th>)}<th>Done</th></tr></thead>
      <tbody>{weeks.map(w => {
        const k = block.wk(w), pr = weekProgress(block, logs, w), pct = pr.t ? Math.round((pr.d / pr.t) * 100) : 0;
        return <tr className={currentWeek === w ? 'cur' : ''} key={w}>
          <td><button className={'tick ph-' + k.ph} style={{padding: '2px 8px'}} id={'go-' + w} onClick={() => actions.goToWeek(w)}>W{w}</button></td>
          <td>{dstr(dateOf(block.start, w, 0))} – {dstr(dateOf(block.start, w, 6))}</td>
          <td><span style={{color: `var(--${k.ph})`, fontWeight: 600}}>{k.n != null ? k.n + ' ' + k.label : k.label}</span></td>
          <td>{block.scheme(w)}</td>
          {block.series.map(n => <td className="num" key={n}><SeriesCell block={block} logs={logs} w={w} name={n} /></td>)}
          <td><div className="bar" title={`${pr.d}/${pr.t} sets`}><i style={{width: pct + '%'}}></i></div></td>
        </tr>;
      })}</tbody>
    </table></div>
    {block.series.length > 0 && <p className="note">Top-set targets, with your heaviest ticked set underneath.</p>}
  </>;
}

/** A series' top-set target for the week ("Est." on a singles day), with the heaviest ticked set underneath. */
function SeriesCell({block, logs, w, name}: {block: Block; logs: Logs; w: number; name: string}) {
  const target = seriesTarget(block, w, name);
  if (!target) return <>–</>;
  const best = bestSet(block, logs, w, name);
  return <>{target.load != null ? fmt(target.load) : 'Est.'}{best && <><br /><span className="muted small">{fmtSet(best)}</span></>}</>;
}

/**
 * One reference value. What the lifter types is kept locally while the input has focus, so a value the block can't
 * use yet (an empty box, "1") never snaps back; each keystroke is still sent on, and leaving the input redraws.
 */
function RefInput({id, r, units, actions}: {id: string; r: Ref; units: string; actions: BlockTabActions}) {
  const [typed, setTyped] = useState<string | null>(null);
  const stored = r.value == null ? '' : String(fmt(r.value));
  return <label className="f" htmlFor={'ref-' + id}>{r.name} ({units})
    <input type="text" inputMode="decimal" id={'ref-' + id} value={typed ?? stored}
      onChange={e => { setTyped(e.target.value); actions.setRef(id, parseFloat(e.target.value)); }}
      onBlur={() => { if (typed !== null) { setTyped(null); actions.commitRefs(); } }} />
  </label>;
}

function MaxEstimateCard({block, logs}: {block: Block; logs: Logs}) {
  const m = maxEstimates(block, logs);
  if (!m) return null;
  const table = [...(block.plan.rpeTable || [])].sort((a, b) => a.rpe - b.rpe);
  return <div className="card"><h3>{m.weeks.length <= 3 ? 'Week ' + m.weeks.join(', ') + ' max' : 'Max'} estimate</h3>
    <table><thead><tr><th>Lift</th><th className="num">Heaviest single</th><th className="num">Est. max</th><th className="num">Change</th></tr></thead>
      <tbody>{m.rows.map((row, i) => <tr key={i}>
        <td>{row.label}</td><td className="num">{fmtSet(row.best)}</td><td className="num">{row.estimate ? fmt(row.estimate) : '–'}</td>
        <td className="num">{row.change != null ? (row.change >= 0 ? '+' : '') + fmt(row.change) : '–'}</td>
      </tr>)}</tbody></table>
    <p className="note" style={{marginTop: '8px'}}>RPE chart: {table.map(x => `${x.rpe} = ${fmt(+(x.pct * 100).toFixed(1))}%`).join(', ')}. Copy each estimate into the reference values for the next block.</p>
  </div>;
}
