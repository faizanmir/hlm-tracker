// The Compare tab: every week side by side, each cell with the change from the last week that has a value.
import type {Block} from '../model/block';
import type {CompareCell} from '../model/compare';
import {compareRows} from '../model/compare';
import {planViews} from '../model/views';
import type {WeekStats} from '../model/stats';

export interface CompareTabProps {
  block: Block;
  /** Stats of weeks 1..block.weeks, in order. */
  stats: WeekStats[];
  /** Week of today within the block (may be outside 1..weeks). */
  currentWeek: number;
  /** Open week w on the Train tab. */
  goToWeek(w: number): void;
}

export function CompareTab({block, stats, currentWeek, goToWeek}: CompareTabProps) {
  const weeks = stats.map((_, i) => i + 1);
  const cur = (w: number) => (currentWeek === w ? ' curw' : '');
  const rows = planViews(block).compare || [];
  return <>
    <div className="head"><div className="eyebrow">Weeks 1–{block.weeks}</div><h2>Week by week</h2>
      <p className="rule">Each cell shows the change from the last week that has a value. Tap a week to open it.</p></div>
    {rows.length === 0 ? <div className="card"><p className="note">This plan defines no comparisons.</p></div> : <div className="card tbl cmp"><table>
      <thead><tr><th>Metric</th>{weeks.map(w => (
        <th className={`num${cur(w)}`} key={w}>
          <button style={{color: 'var(--ph)'}} onClick={() => goToWeek(w)}>W{w}<br />{block.wk(w).label}</button>
        </th>
      ))}</tr></thead>
      <tbody>{compareRows(block, stats, rows).map(row => (
        <tr key={row.label}><td>{row.label}</td>
          {row.cells.map((c, i) => <td className={'num' + cur(i + 1)} key={i}><Cell cell={c} /></td>)}</tr>
      ))}</tbody>
    </table></div>}
  </>;
}

function Cell({cell}: {cell: CompareCell | null}) {
  if (!cell) return <>–</>;
  return <>{cell.text}{cell.sub != null && <small>{cell.sub}</small>}
    {cell.delta && <small className={cell.delta.up ? 'up' : ''}>{cell.delta.text}</small>}</>;
}
