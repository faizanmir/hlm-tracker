// The Train tab for one day: warm-up, every exercise with its sets, extra fields, notes and the done button.
// A rest or recovery day shows its text, notes and (for recovery) a done button.
import {useState} from 'react';
import type {PlateSetup} from '../model/plates';
import {platesFor} from '../model/plates';
import type {LogKey} from '../../program.js';
import {DEFAULT_FIELDS, dstr} from '../../program.js';
import type {Block, BlockItem, TrainDay as TrainDayPlan} from '../model/block';
import {DAY_NAMES, dateOf} from '../model/dates';
import {fmt, fmtSet} from '../model/format';
import type {Logs, Session, SetLog} from '../model/logs';
import {extraVal} from '../model/logs';
import {dayProgress, prevEntry} from '../model/stats';
import type {Seg} from '../model/train';
import {plainText, prescription, prevLine, setInputSpec, setTarget} from '../model/train';
import {DraftField} from './DraftField';
import {FieldForm} from './FieldForm';
import type {Records} from '../model/records';
import {setKey} from '../model/records';

export interface TrainDayActions {
  toggleWarm(i: number): void;
  tickSet(ex: BlockItem, si: number): void;
  /** A set field as typed. */
  typeSet(ex: BlockItem, si: number, key: LogKey, value: string): void;
  setExtra(exId: string, fieldId: string, value: string): void;
  /** One daily readiness answer; null clears it. */
  setReady(fieldId: string, value: string | number | null): void;
  setNotes(value: string): void;
  toggleDone(): void;
  /** A typed field lost focus: redraw what depends on it. */
  commit(): void;
}
export interface TrainDayProps {
  block: Block;
  logs: Logs;
  week: number;
  day: number;
  /** Records for the plan's record tracks: a ticked set that was a new best says so. */
  records?: Records;
  /** The lifter's bar and plates: tapping a kg load shows the plates per side. Absent, or a plan in lb, shows none. */
  plates?: PlateSetup;
  actions: TrainDayActions;
}

const SUFFIX = {load: 'w', reps: 'r', rpe: 'p', time: 't', distance: 'd'} as const;
const COL = {load: 'minmax(0,1fr)', reps: 'minmax(0,.8fr)', rpe: 'minmax(0,.8fr)', time: 'minmax(0,1fr)', distance: 'minmax(0,.9fr)'} as const;

export function TrainDay(p: TrainDayProps) {
  const {block, logs, week: w, day: d, actions} = p;
  const k = block.wk(w), day = block.day(w, d), s: Session = logs.session(w, d) || {};
  const rule = block.rule(w);
  const head = <div className="head">
    <div className="eyebrow">Week {w} · {DAY_NAMES[d]} {dstr(dateOf(block.start, w, d))}<span className="chip">{k.label}</span></div>
    <h2>{day.title}</h2>{day.type === 'train' && rule && <p className="rule">{rule}</p>}
  </div>;
  if (day.type !== 'train') {
    return <>{head}
      <div className="card restcard"><p>{day.text}</p>
        {day.type === 'recovery' && <button className={'btn ' + (s.done ? 'ok' : '')} id="rest-done" onClick={actions.toggleDone}>
          {s.done ? '✓ Recovery done' : 'Mark recovery done'}</button>}
        <label className="f" htmlFor={`notes-${w}-${d}`} style={{width: '100%'}}>Notes
          <DraftField multiline id={`notes-${w}-${d}`} placeholder="Steps, how you feel…" stored={s.notes || ''} onType={actions.setNotes} onCommit={actions.commit} />
        </label>
      </div>
    </>;
  }
  const prog = dayProgress(block, logs, w, d);
  return <>{head}
    {block.readiness.length > 0 && <div className="card" id="ready">
      <div className="eyebrow">How do you feel today?</div>
      <FieldForm fields={block.readiness} values={s.ready || {}} inputId={id => `rd-${id}-${w}-${d}`} rateId={(id, n) => `rd-${id}-${w}-${d}-${n}`}
        set={actions.setReady} commit={actions.commit} />
    </div>}
    <Warmup block={block} day={day} s={s} actions={actions} />
    <div className="card">{day.items.map(ex => <Exercise key={ex.id} {...p} ex={ex} s={s} />)}</div>
    <div className="card"><label className="f" htmlFor={`notes-${w}-${d}`}>Session notes
      <DraftField multiline id={`notes-${w}-${d}`} placeholder="How it went, anything off-script…" stored={s.notes || ''} onType={actions.setNotes} onCommit={actions.commit} />
    </label></div>
    <div className="flex">
      <button className={'btn ' + (s.done ? 'ok' : '')} id="sess-done" onClick={actions.toggleDone}>{s.done ? '✓ Session complete' : 'Mark session complete'}</button>
      <span className="muted small" id="sets-count">{`${prog.done}/${prog.total} sets ticked`}</span>
    </div>
  </>;
}

function Segs({segs}: {segs: Seg[]}) {
  return <>{segs.map((x, i) => x.strong ? <strong key={i}>{x.text}</strong> : x.text)}</>;
}

function Warmup({block, day, s, actions}: {block: Block; day: TrainDayPlan; s: Session; actions: TrainDayActions}) {
  const warm = block.warmup(day);
  if (!warm.length) return null;
  const done = (i: number) => !!(s.warm || {})[i];
  return <div className="card"><div className="eyebrow" style={{marginBottom: '8px'}}>Warm-up</div><div className="warm">
    {warm.map((t, i) => <button className="tick" id={'wu-' + i} key={i} aria-pressed={done(i)} onClick={() => actions.toggleWarm(i)}>{done(i) ? '✓ ' : ''}{t}</button>)}
  </div></div>;
}

function Exercise({block, logs, week: w, day: d, records, plates, actions, ex, s}: TrainDayProps & {ex: BlockItem; s: Session}) {
  const [shown, setShown] = useState<number | null>(null);
  const custom = ex.fields.join() !== DEFAULT_FIELDS.join();
  const label = (f: keyof typeof COL) => ({load: block.units, reps: 'Reps', rpe: 'RPE', time: 'Time', distance: block.distanceUnit})[f];
  return <div className={'ex' + (ex.track ? ' main' : '')}>
    <div className="exh"><span className="exn">{ex.name}</span><span className="rx"><Segs segs={prescription(block, ex)} /></span></div>
    {ex.note && <p className="note">{ex.note}</p>}
    <div className="sets" style={custom ? {gridTemplateColumns: `24px minmax(0,1.15fr) ${ex.fields.map(f => COL[f]).join(' ')} 40px`} : undefined}>
      <span className="lab">#</span><span className="lab">Target</span>{ex.fields.map(f => <span className="lab" key={f}>{label(f)}</span>)}<span className="lab"></span>
      {ex.sets.map((st, si) => {
        const a: SetLog = ((s.sets || {})[ex.id] || {})[si] || {}, idp = `${w}-${d}-${ex.id}-${si}`;
        const target = setTarget(block, ex, st), prev = prevEntry(logs, w, d, ex, si);
        const best = a.done ? records?.newBest.get(setKey(block.id, w, d, ex.id, si)) : undefined;
        return <div className={'row' + (a.done ? ' done' : '') + (st.opt ? ' opt' : '')} data-ex={ex.id} data-si={si} key={si}>
          <span className="sn">{ex.singles ? 'S' + (si + 1) : si + 1}</span>
          {(() => {
            const title = plainText(target) + (st.rpe ? ' @ RPE ' + st.rpe : ''), inner = <><Segs segs={target} />{st.rpe ? <> <span className="muted">@{st.rpe}</span></> : null}</>;
            return loadFor(a, st) == null || !plates || block.units !== 'kg' ? <span className="tg" title={title}>{inner}</span>
              : <button className="tg" id={'pl-btn-' + idp} title={title} aria-expanded={shown === si} aria-label={`${title}: show plates`}
                onClick={() => setShown(shown === si ? null : si)}>{inner}</button>;
          })()}
          {ex.fields.map(f => {
            const spec = setInputSpec(block, ex, st, f, si);
            return <DraftField key={f} inputMode={spec.inputMode} id={`i-${idp}-${SUFFIX[f]}`} stored={a[spec.key] ?? ''} placeholder={spec.placeholder}
              aria-label={spec.label} onType={v => actions.typeSet(ex, si, spec.key, v.trim())} onCommit={actions.commit} />;
          })}
          <button className="chk" id={'c-' + idp} aria-pressed={!!a.done} aria-label={`Set ${si + 1} done`} onClick={() => actions.tickSet(ex, si)}>✓</button>
          {prev && <Prev block={block} ex={ex} w={w} prev={prev} cur={a} id={'pv-' + idp} />}
          {best && <span className="prev best" id={'nb-' + idp}>★ New best × {best.reps}: <b>{fmt(best.load)} {best.units}</b></span>}
          {shown === si && plates && loadFor(a, st) != null && <PlatesLine load={loadFor(a, st)!} setup={plates} id={'pl-' + idp} />}
        </div>;
      })}
    </div>
    {ex.extra.length > 0 && <div className="extra">{ex.extra.map(f => {
      const v = extraVal(s, ex.id, f.id), id = `x-${w}-${d}-${ex.id}-${f.id}`;
      return f.type === 'choice'
        ? <select key={f.id} id={id} data-xf={f.id} data-ex={ex.id} aria-label={f.label} value={v} onChange={e => actions.setExtra(ex.id, f.id, e.target.value)}>
          <option value="">{f.label}</option>{(f.options || []).map(o => <option key={o}>{o}</option>)}</select>
        : <DraftField key={f.id} id={id} data-xf={f.id} data-ex={ex.id} stored={v} placeholder={f.label} aria-label={f.label}
          onType={val => actions.setExtra(ex.id, f.id, val)} onCommit={actions.commit} />;
    })}</div>}
  </div>;
}

function Prev({block, ex, w, prev, cur, id}: {block: Block; ex: BlockItem; w: number; prev: SetLog; cur: SetLog; id: string}) {
  const l = prevLine(block, ex, w, prev, cur);
  return <span className="prev" id={id}>{l.label}<b>{l.main}</b>{l.rpe}
    {l.change === 'matched' ? ' · matched' : l.change ? <> · <span className={l.change.up ? 'up' : ''}>{l.change.text}</span></> : null}</span>;
}

/** The load to plate up: what was typed, if it is a number, else the plan's number; null when there is none. */
function loadFor(a: SetLog, st: {load?: number | string}): number | null {
  const typed = a.w != null && a.w !== '' ? Number(a.w) : NaN;
  if (typed > 0) return typed;
  return typeof st.load === 'number' && st.load > 0 ? st.load : null;
}

function PlatesLine({load, setup, id}: {load: number; setup: PlateSetup; id: string}) {
  const r = platesFor(load, setup);
  return <span className="prev plates" id={id}>
    {r.kind === 'bar' ? <>{fmt(load)} kg: <b>the bar alone</b></>
      : r.kind === 'below' ? <>{fmt(load)} kg is lighter than your {fmt(r.bar)} kg bar</>
        : <>{fmt(r.short ? r.loaded : load)} kg: <b>{r.perSide.length ? r.perSide.map(fmt).join(' + ') : 'no plates'}</b> per side on a {fmt(setup.bar)} kg bar
          {r.short ? <> · <span className="warn-text">{fmt(r.short)} kg short of {fmt(load)}: your plates go no closer</span></> : null}</>}
  </span>;
}

