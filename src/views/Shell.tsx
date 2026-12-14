// The page: a sticky header (title, block picker, sync status, tabs, week and day strips) above the current view.
import {useLayoutEffect, useRef} from 'react';
import type {ReactNode} from 'react';
import {dstr, MON} from '../../program.js';
import type {Block} from '../model/block';
import {DAY_NAMES, dateOf} from '../model/dates';
import type {Logs} from '../model/logs';
import {dayProgress} from '../model/stats';
import type {Account} from './Profile';
import {Avatar} from './Profile';

export type Tab = 'train' | 'week' | 'compare' | 'records' | 'block' | 'rules' | 'profile';
const TABS: [Tab, string][] = [['train', 'Train'], ['week', 'Week log'], ['compare', 'Compare'], ['records', 'Records'], ['block', 'Block'], ['rules', 'Rules']];

export interface ShellProps {
  title: string;
  /** The title is the app name, shown as written rather than in capitals. */
  brand?: boolean;
  sub: string;
  sync: string;
  /** Shown when there are two or more blocks to choose from. */
  picker: {blocks: Pick<Block, 'id' | 'name' | 'start'>[]; selected: string; onPick(id: string): void} | null;
  /** The tabs and strips, absent on the sign-in screen and while there is no plan. */
  nav: NavProps | null;
  /** The signed-in account: a button that opens the profile. Absent on the sign-in screen. */
  account?: {account: Account; open: boolean; onOpen(): void} | null;
  /** Fixed to the bottom of the screen on every tab, e.g. the rest timer. */
  footer?: ReactNode;
  children: ReactNode;
}
export interface NavProps {
  block: Block;
  logs: Logs;
  tab: Tab;
  week: number;
  day: number;
  today: {w: number; d: number};
  onTab(tab: Tab): void;
  onWeek(w: number): void;
  onDay(d: number): void;
}

export function Shell({title, brand, sub, sync, picker, nav, account, footer, children}: ShellProps) {
  return <>
    <header><div className="wrap">
      <div className="top"><h1 className={brand ? 'brand' : undefined}>{title}<small id="sub">{sub}</small></h1>
        {picker && <select id="bpick" aria-label="Block" style={{width: 'auto'}} value={picker.selected} onChange={e => picker.onPick(e.target.value)}>
          {picker.blocks.map(b => <option value={b.id} key={b.id}>{b.name} · {dstr(b.start)}</option>)}
        </select>}
        <span className="sync" id="sync">{sync}</span>
        {account && <button className="me" id="profile-btn" aria-label="Profile" aria-pressed={account.open} onClick={account.onOpen}>
          <Avatar account={account.account} size={32} /></button>}</div>
      <div className="tabs" role="group" aria-label="View" hidden={!nav}>
        {TABS.map(([id, label]) => <button id={'t-' + id} key={id} aria-pressed={nav ? nav.tab === id : undefined} onClick={() => nav?.onTab(id)}>{label}</button>)}
      </div>
      {nav ? <Strips {...nav} /> : <><div className="strip" id="weeks" hidden></div><div className="days" id="days" hidden></div></>}
    </div></header>
    <main className={'wrap' + (footer ? ' has-footer' : '')} id="app">{children}</main>
    {footer}
  </>;
}

function Strips({block, logs, tab, week, day, today, onWeek, onDay}: NavProps) {
  const strip = useRef<HTMLDivElement>(null);
  const weeksHidden = tab === 'block' || tab === 'rules' || tab === 'compare' || tab === 'records' || tab === 'profile';
  // Keep the selected week in the middle of the strip.
  useLayoutEffect(() => {
    const st = strip.current, cur = st?.querySelector<HTMLElement>('#wk-' + week);
    if (st && cur && !weeksHidden) st.scrollLeft = Math.max(0, cur.offsetLeft - st.clientWidth / 2 + cur.clientWidth / 2);
  });
  const range = (w: number) => `${DAY_NAMES[0]} ${dstr(dateOf(block.start, w, 0))} – ${DAY_NAMES[6]} ${dstr(dateOf(block.start, w, 6))}`;
  return <>
    <div className="strip" id="weeks" ref={strip} hidden={weeksHidden}>
      {Array.from({length: block.weeks}, (_, i) => i + 1).map(w => {
        const k = block.wk(w);
        return <button className={`wk${today.w === w ? ' now' : ''}`} id={'wk-' + w} key={w} aria-pressed={week === w} title={range(w)}
          onClick={() => onWeek(w)}><b>W{w}</b><span>{k.label}</span></button>;
      })}
    </div>
    <div className="days" id="days" hidden={tab !== 'train'}>
      {DAY_NAMES.map((name, d) => {
        const p = dayProgress(block, logs, week, d), dt = dateOf(block.start, week, d);
        const cls = ['day', block.day(week, d).type !== 'train' ? 'rest' : '', p.done > 0 ? (p.done >= p.total ? 'full' : 'has') : '',
          today.w === week && today.d === d ? 'today' : ''].join(' ');
        return <button className={cls} id={'dy-' + d} key={d} aria-pressed={day === d} onClick={() => onDay(d)}>
          <b>{name}</b><span>{`${dt.getDate()} ${MON[dt.getMonth()]}`}</span><i></i></button>;
      })}
    </div>
  </>;
}
