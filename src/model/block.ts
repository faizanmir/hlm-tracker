// A block is one dated plan, in the shape every view reads. It holds no data of its own beyond the plan.
import {DEFAULT_FIELDS, LOG_KEY, PHASES, parseDate, resolveLoad} from '../../program.js';
import type {CheckinField, ExtraField, Load, LogKey, Phase, Plan, PlanItem, SetField} from '../../program.js';
import {DAY_IDS, weekDayOf} from './dates';

/** Where the block came from: a version 2 plan, or a version 1 program upgraded on read. */
export type BlockSource = 'plan' | 'v1';

export interface WeekInfo {
  label: string;
  ph: Phase;
  n?: number;
  deload: boolean;
  test: boolean;
  rule: string;
  scheme: string;
}
export interface BlockSet {
  /** The load as shown: a number, text, or null when its reference value is not set yet. */
  load: number | string | null | undefined;
  /** The load as the plan wrote it. */
  spec: Load | undefined;
  reps: number | string | undefined;
  time: number | string | undefined;
  distance: number | string | undefined;
  rpe: number | string | undefined;
  opt: boolean;
}
export interface BlockItem {
  id: string;
  name: string;
  rpe: string;
  note: string;
  track: string | null;
  singles: boolean;
  estimate: string | null;
  extra: ExtraField[];
  fields: SetField[];
  /** Log keys that must all hold a value for the set to tick itself: every field except RPE. */
  need: LogKey[];
  sets: BlockSet[];
}
export type BlockDay =
  | {type: 'rest' | 'recovery'; title: string; text: string}
  | {type: 'train'; title: string; warmup: string[] | undefined; items: BlockItem[]};
export type TrainDay = Extract<BlockDay, {type: 'train'}>;

export interface Block {
  id: string;
  name: string;
  /** Prefix of this block's log document IDs: "{id}~", or "" for HLM logs not yet copied to standard IDs. */
  prefix: string;
  start: Date;
  weeks: number;
  plan: Plan;
  source: BlockSource;
  units: 'kg' | 'lb';
  distanceUnit: 'km' | 'mi' | 'm';
  series: string[];
  checkin: CheckinField[];
  has: {volume: boolean; distance: boolean; time: boolean};
  wk(w: number): WeekInfo;
  rule(w: number): string;
  scheme(w: number): string;
  warmup(day: {warmup?: string[]}): string[];
  day(w: number, d: number): BlockDay;
}

/** Chart series: the track names in the order they first appear in the plan. */
export function trackSeries(plan: Plan): string[] {
  const out: string[] = [];
  for (let w = 1; w <= plan.weeks; w++)
    for (const dd of DAY_IDS) {
      const x = plan.days['w' + w + '-' + dd];
      if (x && x.type === 'train') for (const it of x.items || []) if (it.track && !out.includes(it.track)) out.push(it.track);
    }
  return out;
}

/**
 * The block for a valid version 2 plan. `legacyIds` is true only for the HLM block while its logs still live at
 * their original unprefixed IDs (w4-mon, w4).
 */
export function planBlock(id: string, plan: Plan, source: BlockSource, legacyIds = false): Block {
  const meta = (w: number): WeekInfo => {
    const m = (plan.weekMeta || {})[w] || {};
    const k: WeekInfo = {label: m.label || 'Week ' + w, ph: m.ph && PHASES.includes(m.ph) ? m.ph : 'vol', deload: !!m.deload,
      test: !!m.test, rule: m.rule || '', scheme: m.scheme || ''};
    if (Number.isInteger(m.n)) k.n = m.n;
    return k;
  };
  const items = Object.values(plan.days).flatMap(d => (d.type === 'train' ? d.items || [] : []));
  const has = (f: SetField) => items.some(it => (it.fields || DEFAULT_FIELDS).includes(f));
  return {
    id, name: plan.name, prefix: legacyIds ? '' : id + '~', start: parseDate(plan.start) as Date, weeks: plan.weeks, plan, source,
    units: plan.units, distanceUnit: plan.distanceUnit || 'km', series: trackSeries(plan), checkin: plan.checkin || [],
    has: {volume: has('load') && has('reps'), distance: has('distance'), time: has('time')},
    wk: meta, rule: w => meta(w).rule, scheme: w => meta(w).scheme, warmup: day => day.warmup || plan.warmup || [],
    day: (w, d) => {
      const x = plan.days['w' + w + '-' + DAY_IDS[d]];
      if (!x || x.type === 'rest') return {type: 'rest', title: (x && x.title) || 'Rest', text: (x && x.text) || 'Rest day.'};
      if (x.type === 'recovery') return {type: 'recovery', title: x.title || 'Active recovery', text: x.text || ''};
      return {type: 'train', title: x.title || 'Training', warmup: x.warmup, items: (x.items || []).map(it => {
        const fields = it.fields || DEFAULT_FIELDS;
        return {id: it.id, name: it.name, rpe: it.rpe || '', note: it.note || '', track: it.track || null, singles: !!it.singles,
          estimate: it.estimate || null, extra: it.extra || [], fields, need: fields.filter(f => f !== 'rpe').map(f => LOG_KEY[f]),
          sets: it.sets.map(st => ({load: resolveLoad(st.load, plan), spec: st.load, reps: st.reps, time: st.time,
            distance: st.distance, rpe: st.rpe, opt: !!st.opt}))};
      })};
    },
  };
}

/** The chosen block, else the one running today, else the last one already started, else the first. */
export function pickBlock(list: Block[], chosenId: string | undefined, today: Date): Block | undefined {
  const chosen = list.find(b => b.id === chosenId);
  if (chosen) return chosen;
  return list.find(b => {
    const x = weekDayOf(b.start, today);
    return x.w >= 1 && x.w <= b.weeks;
  }) || [...list].reverse().find(b => b.start <= today) || list[0];
}

/** The first Monday on or after both today and the end of every block: where a new upload starts by default. */
export function nextFreeMonday(list: Pick<Block, 'start' | 'weeks'>[], today: Date): Date {
  let t = new Date(today);
  for (const b of list) {
    const e = new Date(b.start);
    e.setDate(e.getDate() + b.weeks * 7);
    if (e > t) t = e;
  }
  while (t.getDay() !== 1) t.setDate(t.getDate() + 1);
  return t;
}

export function phaseLabel(k: Pick<WeekInfo, 'n' | 'label'>): string {
  return (k.n != null ? 'Phase ' + k.n + ' ' : '') + k.label;
}

/** Day index and heaviest numeric target of a tracked series in week w. load is null on a singles day. */
export function seriesTarget(block: Block, w: number, name: string): {d: number; load: number | null} | null {
  for (let d = 0; d < 7; d++) {
    const day = block.day(w, d);
    if (day.type !== 'train') continue;
    const ex = day.items.filter(e => e.track === name);
    if (!ex.length) continue;
    if (ex.some(e => e.singles)) return {d, load: null};
    const v = ex.flatMap(e => e.sets.map(x => x.load)).filter((x): x is number => typeof x === 'number');
    return {d, load: v.length ? Math.max(...v) : null};
  }
  return null;
}

/** Every exercise in the plan with its week number, in plan order. */
export function planItems(plan: Plan): {w: number; it: PlanItem}[] {
  const out: {w: number; it: PlanItem}[] = [];
  for (const [k, d] of Object.entries(plan.days)) {
    const w = +/^w(\d+)/.exec(k)![1];
    if (d.type === 'train') for (const it of d.items || []) out.push({w, it});
  }
  return out;
}
