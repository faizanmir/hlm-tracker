// The Block tab: week-by-week overview, program upload and data tools.
import {TemplatesCard} from './TemplatesCard';
import type {TemplatesCardProps} from './TemplatesCard';
import {dstr} from '../../program.js';
import type {Block} from '../model/block';
import {dateOf} from '../model/dates';
import {fmtSet} from '../model/format';
import type {Logs} from '../model/logs';
import {bestSet, weekProgress} from '../model/stats';
import type {BadProgram} from './BadPrograms';
import {BadPrograms} from './BadPrograms';
import type {DataActions} from './DataCard';
import {DataCard} from './DataCard';
import type {UploadActions, UploadState} from './UploadCard';
import {UploadCard} from './UploadCard';

export interface BlockTabActions {
  /** Open week w on the Train tab. */
  goToWeek(w: number): void;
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
  /** "Start from a template"; absent shows none. */
  templates?: TemplatesCardProps;
}

export function BlockTab(p: BlockTabProps) {
  const {block} = p;
  return <>
    <div className="head"><div className="eyebrow">{block.name} · starts Mon {dstr(block.start)} {block.start.getFullYear()}</div>
      <h2>{block.weeks}-week overview</h2></div>
    <BadPrograms bad={p.bad} />
    <Overview {...p} />
    {p.templates && <TemplatesCard {...p.templates} />}
    <UploadCard state={p.upload} actions={p.uploadActions} />
    <DataCard email={p.email} actions={p.dataActions} />
  </>;
}

function Overview({block, logs, currentWeek, actions}: BlockTabProps) {
  const weeks = Array.from({length: block.weeks}, (_, i) => i + 1);
  return <>
    <div className="card tbl"><table>
      <thead><tr><th>Wk</th><th>Dates</th><th>Week</th><th>Scheme</th>{block.series.map(n => <th className="num" key={n}>{n}</th>)}<th>Done</th></tr></thead>
      <tbody>{weeks.map(w => {
        const k = block.wk(w), pr = weekProgress(block, logs, w), pct = pr.t ? Math.round((pr.d / pr.t) * 100) : 0;
        return <tr className={currentWeek === w ? 'cur' : ''} key={w}>
          <td><button className="tick" style={{padding: '2px 8px'}} id={'go-' + w} onClick={() => actions.goToWeek(w)}>W{w}</button></td>
          <td>{dstr(dateOf(block.start, w, 0))} – {dstr(dateOf(block.start, w, 6))}</td>
          <td><span style={{fontWeight: 600}}>{k.label}</span></td>
          <td>{block.scheme(w)}</td>
          {block.series.map(n => <td className="num" key={n}><SeriesCell block={block} logs={logs} w={w} name={n} /></td>)}
          <td><div className="bar" title={`${pr.d}/${pr.t} sets`}><i style={{width: pct + '%'}}></i></div></td>
        </tr>;
      })}</tbody>
    </table></div>
    {block.series.length > 0 && <p className="note">Your heaviest ticked set of each lift.</p>}
  </>;
}

/** A series' heaviest ticked set of the week, or a dash. */
function SeriesCell({block, logs, w, name}: {block: Block; logs: Logs; w: number; name: string}) {
  const best = bestSet(block, logs, w, name);
  return <>{best ? fmtSet(best) : '–'}</>;
}
