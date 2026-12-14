// A form built from a plan's field list (the weekly check-in, or daily readiness): scales as number buttons, numbers
// as short fields side by side, text as full-width boxes. Typed values are sent on every keystroke.
import type {CheckinField} from '../../program.js';
import {scaleRange} from '../model/format';
import {DraftField} from './DraftField';

export interface FieldFormProps {
  fields: CheckinField[];
  /** The stored answers by field id; missing ones show empty. */
  values: Record<string, unknown>;
  /** Builds each field's element id, so two forms never share ids. */
  inputId(fieldId: string): string;
  /** Builds the id of one scale button. */
  rateId(fieldId: string, n: number): string;
  /** One answer; null clears it. */
  set(id: string, value: string | number | null): void;
  /** A typed field lost focus: redraw what depends on it. */
  commit(): void;
}

export function FieldForm({fields, values, inputId, rateId, set, commit}: FieldFormProps) {
  const shown = (id: string) => (values[id] == null ? '' : String(values[id]));
  const top = fields.filter(c => c.type !== 'text');
  return <>
    {top.length > 0 && <div className="grid2">{top.map(c => c.type === 'scale'
      ? <Rate key={c.id} c={c} value={values[c.id]} id={n => rateId(c.id, n)} onPick={n => set(c.id, values[c.id] === n ? null : n)} />
      : <label className="f" htmlFor={inputId(c.id)} key={c.id}>{c.label}{c.unit ? ` (${c.unit})` : ''}
        <DraftField inputMode="decimal" id={inputId(c.id)} stored={shown(c.id)} onType={v => set(c.id, v)} onCommit={commit} />
      </label>)}</div>}
    {fields.filter(c => c.type === 'text').map(c => <label className="f" htmlFor={inputId(c.id)} style={{marginTop: '10px'}} key={c.id}>{c.label}
      <DraftField multiline id={inputId(c.id)} stored={shown(c.id)} onType={v => set(c.id, v)} onCommit={commit} />
    </label>)}
  </>;
}

/** A 1–5 (or the field's range) picker; tapping the chosen number again clears it. */
function Rate({c, value, id, onPick}: {c: CheckinField; value: unknown; id(n: number): string; onPick(n: number): void}) {
  const [lo, hi] = scaleRange(c), ns: number[] = [];
  for (let n = lo; n <= hi; n++) ns.push(n);
  return <label className="f">{c.label}<div className="rate" role="group" aria-label={c.label}>
    {ns.map(n => <button key={n} id={id(n)} aria-pressed={value === n} onClick={() => onPick(n)}>{n}</button>)}
  </div></label>;
}
