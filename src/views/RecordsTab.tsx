// The Records tab: for each track the plan lists, the heaviest ticked set at each rep count across every block.
import {dstr} from '../../program.js';
import {DAY_NAMES} from '../model/dates';
import {fmt} from '../model/format';
import type {LiftRecord, Records} from '../model/records';

export interface RecordsTabProps {
  blockName: string;
  records: Records;
}

export function RecordsTab({blockName, records}: RecordsTabProps) {
  return <>
    <div className="head"><div className="eyebrow">{blockName}</div><h2>Records</h2>
      <p className="rule">Your heaviest ticked set at each rep count, across every block. Nothing is estimated.</p></div>
    {records.tracks.length === 0
      ? <div className="card" id="no-records"><p>This plan lists no records. Ask Claude to add the lifts you want here, as views.records in the plan.</p></div>
      : records.tracks.map(({track, best}) => <div className="card" key={track}>
        <div className="eyebrow" style={{marginBottom: '8px'}}>{track}</div>
        {best.length === 0
          ? <p className="muted small">Nothing ticked yet.</p>
          : <table className="cmp rec"><thead><tr><th>Reps</th><th>Best</th><th>When</th></tr></thead>
            <tbody>{best.map(r => <tr key={r.units + r.reps} id={`rec-${slug(track)}-${r.reps}${r.units === 'kg' ? '' : '-' + r.units}`}>
              <td>× {r.reps}</td><td><b>{fmt(r.load)} {r.units}</b></td><td>{when(r)}</td></tr>)}</tbody></table>}
      </div>)}
  </>;
}

/** "Mon 4 Jan 2027 · January block W1" */
export const when = (r: LiftRecord) => `${DAY_NAMES[r.day]} ${dstr(r.date)} ${r.date.getFullYear()} · ${r.blockName} W${r.week}`;

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');
