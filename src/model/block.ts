// A block is one dated plan, in the shape every view reads. It holds no data of its own beyond the plan.
import {DEFAULT_FIELDS, isObj, LOG_KEY, parseDate} from '../../program.js';
import type {CheckinField, ExtraField, LogKey, Plan, SetField} from '../../program.js';
import {DAY_IDS, weekDayOf} from './dates';

export interface WeekInfo {
  label: string;
  rule: string;
  scheme: string;
}
export interface BlockSet {
  /** The load as the plan wrote it: a number or text. An old percent load is not worked out and shows as no load. */
  load: number | string | undefined;
  reps: number | string | undefined;
  time: number | string | undefined;
  distance: number | string | undefined;
  rpe: number | string | undefined;
  /** Seconds to rest after this set: the set's own rest, else the exercise's; null when the plan gives none. */
  rest: number | null;
  opt: boolean;
}
export interface BlockItem {
  id: string;
  name: string;
  rpe: string;
  note: string;
  track: string | null;
  singles: boolean;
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
  /** Prefix of this block's log document IDs: "{id}~". */
  prefix: string;
  start: Date;
  weeks: number;
  plan: Plan;
  units: 'kg' | 'lb';
  distanceUnit: 'km' | 'mi' | 'm';
  series: string[];
  checkin: CheckinField[];
  /** Asked at the top of every training day. */
  readiness: CheckinField[];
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

/** The block for a valid version 2 plan. */
export function planBlock(id: string, plan: Plan): Block {
  const meta = (w: number): WeekInfo => {
    const m = (plan.weekMeta || {})[w] || {};
    return {label: m.label || 'Week ' + w, rule: m.rule || '', scheme: m.scheme || ''};
  };
  const items = Object.values(plan.days).flatMap(d => (d.type === 'train' ? d.items || [] : []));
  const has = (f: SetField) => items.some(it => (it.fields || DEFAULT_FIELDS).includes(f));
  return {
    id, name: plan.name, prefix: id + '~', start: parseDate(plan.start) as Date, weeks: plan.weeks, plan,
    units: plan.units, distanceUnit: plan.distanceUnit || 'km', series: trackSeries(plan), checkin: plan.checkin || [], readiness: plan.readiness || [],
    has: {volume: has('load') && has('reps'), distance: has('distance'), time: has('time')},
    wk: meta, rule: w => meta(w).rule, scheme: w => meta(w).scheme, warmup: day => day.warmup || plan.warmup || [],
    day: (w, d) => {
      const x = plan.days['w' + w + '-' + DAY_IDS[d]];
      if (!x || x.type === 'rest') return {type: 'rest', title: (x && x.title) || 'Rest', text: (x && x.text) || 'Rest day.'};
      if (x.type === 'recovery') return {type: 'recovery', title: x.title || 'Active recovery', text: x.text || ''};
      return {type: 'train', title: x.title || 'Training', warmup: x.warmup, items: (x.items || []).map(it => {
        const fields = it.fields || DEFAULT_FIELDS;
        return {id: it.id, name: it.name, rpe: it.rpe || '', note: it.note || '', track: it.track || null, singles: !!it.singles,
          extra: it.extra || [], fields, need: fields.filter(f => f !== 'rpe').map(f => LOG_KEY[f]),
          sets: it.sets.map(st => ({load: isObj(st.load) ? undefined : st.load as number | string | undefined, reps: st.reps, time: st.time,
            distance: st.distance, rpe: st.rpe, rest: st.rest ?? it.rest ?? null, opt: !!st.opt}))};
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

/** Day index of the first session of a tracked series in week w, or null when it isn't trained that week. */
export function seriesDay(block: Block, w: number, name: string): number | null {
  for (let d = 0; d < 7; d++) {
    const day = block.day(w, d);
    if (day.type === 'train' && day.items.some(e => e.track === name)) return d;
  }
  return null;
}
