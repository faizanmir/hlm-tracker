// What the Train tab shows for one day: prescriptions, set inputs, the last-week line, ticks and the max estimate.
import {estimateMax, LOG_KEY} from '../../program.js';
import type {LogKey, SetField} from '../../program.js';
import type {Block, BlockItem, BlockSet} from './block';
import {fmt, fmtTime} from './format';
import type {Logs, SetLog} from './logs';
import type {BestSet} from './stats';
import {bestFor} from './stats';

/** A run of text; strong marks a prescribed number shown in bold. */
export interface Seg { text: string; strong?: boolean }
export const plainText = (segs: Seg[]) => segs.map(s => s.text).join('');

/** A prescribed value: loads in the plan's units, time as m:ss, a percentage load whose reference is unset by name. */
export function targetSeg(block: Block, st: BlockSet, f: SetField, strong: boolean): Seg | null {
  const v = f === 'load' ? st.load : st[f];
  if (f === 'load' && v === null && st.spec && typeof st.spec === 'object' && 'pct' in st.spec) {
    const r = (block.plan.refs || {})[st.spec.of];
    return {text: `${fmt(+(st.spec.pct * 100).toFixed(2))}% ${r ? r.name : st.spec.of}`};
  }
  if (v == null || v === '') return null;
  if (typeof v !== 'number') return {text: v};
  const text = String(f === 'time' ? fmtTime(v) : fmt(v));
  return strong ? {text, strong: true} : {text};
}

const isStrength = (ex: Pick<BlockItem, 'fields'>) => ex.fields.includes('load') || ex.fields.includes('reps');

/** One set's prescription: "100 × 5" for strength work, "30:00 · 5 km" for time and distance work. Numbers are bold except reps. */
export function setTarget(block: Block, ex: Pick<BlockItem, 'fields'>, st: BlockSet): Seg[] {
  const out: Seg[] = [];
  const join = (parts: Seg[][], sep: string) => parts.forEach((p, i) => { if (i) out.push({text: sep}); out.push(...p); });
  if (isStrength(ex)) {
    join(ex.fields.filter(f => f === 'load' || f === 'reps').map(f => targetSeg(block, st, f, f !== 'reps')).filter((s): s is Seg => !!s).map(s => [s]), ' × ');
  } else {
    join(ex.fields.filter(f => f === 'time' || f === 'distance').map(f => {
      const s = targetSeg(block, st, f, true);
      if (!s) return null;
      return f === 'distance' && typeof st.distance === 'number' ? [s, {text: ' ' + block.distanceUnit}] : [s];
    }).filter((p): p is Seg[] => !!p), ' · ');
  }
  return out;
}

/** The exercise's prescription line: "3 × 5 · 100 kg", "3 × 5/3 · ramp", "up to 3 singles", "1 × 30:00 · 5 km", then its RPE. */
export function prescription(block: Block, ex: BlockItem): Seg[] {
  let out: Seg[];
  if (ex.singles) out = [{text: `up to ${ex.sets.length} singles`}];
  else if (isStrength(ex)) {
    const loads = [...new Set(ex.sets.map(x => x.load))], reps = [...new Set(ex.sets.map(x => x.reps))];
    out = [{text: `${ex.sets.length} × ${reps.join('/')}`}];
    if (ex.fields.includes('load')) {
      out.push({text: ' · '});
      if (loads.length !== 1) out.push({text: 'ramp'});
      else if (typeof loads[0] === 'number') out.push({text: `${fmt(loads[0])} ${block.units}`, strong: true});
      else { const s = targetSeg(block, ex.sets[0], 'load', false); if (s) out.push(s); }
    }
  } else out = [{text: `${ex.sets.length} × `}, ...setTarget(block, ex, ex.sets[0])];
  if (ex.rpe) out.push({text: ' · RPE ' + ex.rpe});
  return out;
}

const MODE: Record<SetField, 'decimal' | 'numeric' | 'text'> = {load: 'decimal', reps: 'numeric', rpe: 'decimal', time: 'text', distance: 'decimal'};
const NAME: Record<SetField, string> = {load: 'weight', reps: 'reps', rpe: 'RPE', time: 'time', distance: 'distance'};

/** How one set input looks: the prescription as placeholder (else the unit), its keyboard, and its accessible label. */
export function setInputSpec(block: Block, ex: Pick<BlockItem, 'name'>, st: BlockSet, f: SetField, si: number) {
  const v = f === 'load' ? st.load : st[f];
  const placeholder = f === 'rpe' ? 'RPE' : typeof v === 'number' ? String(f === 'time' ? fmtTime(v) : fmt(v))
    : f === 'load' ? block.units : f === 'time' ? 'mm:ss' : f === 'distance' ? block.distanceUnit : String(v ?? '');
  const label = f === 'load' ? `${ex.name} set ${si + 1} weight` : `set ${si + 1} ${NAME[f]}`;
  return {key: LOG_KEY[f], placeholder, inputMode: MODE[f], label};
}

/** What ticking or unticking a set writes. Ticking an empty field logs the prescription, where it is a number. */
export function tickFragment(ex: Pick<BlockItem, 'fields'>, st: BlockSet, cur: SetLog): SetLog {
  const a: SetLog = {done: !cur.done};
  if (!a.done) return a;
  for (const f of ex.fields) {
    if (f === 'rpe') continue;
    const key: LogKey = LOG_KEY[f], v = f === 'load' ? st.load : st[f];
    if (!cur[key] && typeof v === 'number') a[key] = String(f === 'time' ? fmtTime(v) : fmt(v));
  }
  return a;
}

export interface PrevLine {
  /** "Last week (W3): " */
  label: string;
  /** The logged values, "100 × 5" or "30:00 · 5 km". */
  main: string;
  /** " @ 8" when an RPE was logged. */
  rpe: string;
  /** How this week's set compares, once comparable values are typed. */
  change: {text: string; up: boolean} | 'matched' | null;
}

/** Last week's same set, and how this week's compares: load first, then reps at the same load. */
export function prevLine(block: Block, ex: Pick<BlockItem, 'fields'>, w: number, prev: SetLog, cur: SetLog): PrevLine {
  const label = `Last week (W${w - 1}): `, rpe = prev.rpe ? ' @ ' + prev.rpe : '';
  if (!isStrength(ex)) {
    const main = ex.fields.filter(f => f !== 'rpe').map(f => (prev[LOG_KEY[f]] || '–') + (f === 'distance' && prev.dist ? ' ' + block.distanceUnit : '')).join(' · ');
    return {label, main, rpe, change: null};
  }
  const main = `${prev.w || '–'} × ${prev.r || '–'}`;
  const pw = parseFloat(prev.w ?? ''), cw = parseFloat(cur.w ?? ''), pr = parseFloat(prev.r ?? ''), cr = parseFloat(cur.r ?? '');
  let change: PrevLine['change'] = null;
  if (!isNaN(pw) && !isNaN(cw) && cw !== pw) change = {text: `${cw > pw ? '▲ +' : '▼ '}${fmt(+Math.abs(cw - pw).toFixed(2))} ${block.units}`, up: cw > pw};
  else if (!isNaN(pr) && !isNaN(cr) && cr !== pr && (isNaN(pw) || cw === pw)) change = {text: `${cr > pr ? '▲ +' : '▼ '}${Math.abs(cr - pr)} reps`, up: cr > pr};
  else if (!isNaN(pw) && cw === pw && cr === pr) change = 'matched';
  return {label, main, rpe, change};
}

export interface DayEstimate {
  title: string;
  best: BestSet | null;
  /** Estimated max, or null without an RPE on the best single. */
  estimate: number | null;
  /** The RPE chart's range, for "needs RPE 8–10". */
  rpeRange: [number, number];
  /** Estimate minus the current reference value, or null. */
  diff: number | null;
}

/** The max estimate for reference value ref from the week's heaviest ticked set of the exercises that estimate it. */
export function dayEstimate(block: Block, logs: Logs, w: number, ref: string, ex: Pick<BlockItem, 'track'>): DayEstimate {
  const best = bestFor(block, logs, w, e => e.estimate === ref), r = (block.plan.refs || {})[ref];
  const estimate = best && best.rpe !== '' ? estimateMax(best.w, best.rpe, block.plan) : null;
  const rpes = (block.plan.rpeTable || []).map(x => x.rpe);
  const value = r ? r.value : undefined;
  return {title: ex.track || (r && r.name) || ref, best, estimate, rpeRange: [Math.min(...rpes), Math.max(...rpes)],
    diff: estimate != null && typeof value === 'number' ? estimate - value : null};
}
