// What the Week log charts and the Compare tab show: the plan's views, resolved against the block and the week stats.
import {TOTAL_METRICS} from '../../program.js';
import type {PlanViews} from '../../program.js';
import type {Block} from './block';
import {fmt, fmtVol} from './format';
import type {WeekStats} from './stats';

export type Metric =
  | {kind: 'sets' | 'volume' | 'distance' | 'time'}
  | {kind: 'top'; track: string}
  | {kind: 'checkin'; id: string};

export function parseMetric(m: string): Metric {
  if (TOTAL_METRICS.includes(m)) return {kind: m as 'sets' | 'volume' | 'distance' | 'time'};
  if (m.startsWith('top:')) return {kind: 'top', track: m.slice(4)};
  return {kind: 'checkin', id: m.slice(8)};
}

/** The metric's value in one week, or null when nothing is logged. A total of 0 counts as nothing logged. */
export function metricValue(m: Metric, x: WeekStats): number | null {
  switch (m.kind) {
    case 'sets': return x.done ? x.pct : null;
    case 'volume': return x.vol || null;
    case 'distance': return x.dist || null;
    case 'time': return x.mins || null;
    case 'top': return x.top[m.track] ?? null;
    case 'checkin': {
      const v = x.ck[m.id];
      if (typeof v === 'number') return v;
      return typeof v === 'string' && v.trim() !== '' && !isNaN(+v) ? +v : null;
    }
  }
}

const SERIES_COLORS = ['var(--vol)', 'var(--int)', 'var(--test)', 'var(--accent)', 'var(--done)', 'var(--warn)', 'var(--ink)'];
const CHECKIN_COLORS = ['var(--accent)', 'var(--done)', 'var(--warn)', 'var(--vol)', 'var(--int)', 'var(--test)', 'var(--ink)'];

export type ChartView =
  | {type: 'bar'; title: string; metric: Metric; fmt: (v: number) => string | number}
  | {type: 'line'; title: string; lines: {name: string; color: string; metric: Metric}[]; range?: [number, number]};

/** The plan's charts, ready to draw. Lines are coloured by position; a lone check-in line is drawn in ink. */
export function chartViews(block: Block, views: PlanViews): ChartView[] {
  return (views.charts || []).map(c => {
    const metrics = c.metrics.map(parseMetric);
    const first = metrics[0];
    if (first.kind === 'sets' || first.kind === 'volume' || first.kind === 'distance' || first.kind === 'time') {
      const f = first.kind === 'sets' ? (v: number) => v + '%' : first.kind === 'volume' ? (v: number) => fmtVol(v, block.units)
        : first.kind === 'distance' ? (v: number) => fmt(v) : (v: number) => v;
      return {type: 'bar', title: c.title, metric: first, fmt: f};
    }
    const lines = metrics.map((m, i) => {
      const palette = m.kind === 'top' ? SERIES_COLORS : CHECKIN_COLORS;
      const name = m.kind === 'top' ? m.track : m.kind === 'checkin' ? block.checkin.find(f => f.id === m.id)?.label ?? m.id : m.kind;
      const color = m.kind === 'checkin' && metrics.length === 1 ? 'var(--ink)' : palette[i % palette.length];
      return {name, color, metric: m};
    });
    return {type: 'line', title: c.title, lines, range: c.range ? [c.range.min, c.range.max] : undefined};
  });
}

/**
 * The charts and Compare rows the block shows. A plan without views gets the set the app has always drawn; that
 * fallback goes once every stored plan carries its own views.
 */
export function planViews(block: Block): PlanViews {
  return block.plan.views || builtInViews(block);
}

export function builtInViews(block: Block): PlanViews {
  const charts: NonNullable<PlanViews['charts']> = [{title: 'Sets done', metrics: ['sets']}];
  const compare: NonNullable<PlanViews['compare']> = [{label: 'Sets done', metric: 'sets'}];
  if (block.has.volume) { charts.push({title: `Volume (${block.units} × reps)`, metrics: ['volume']}); compare.push({label: 'Volume', metric: 'volume'}); }
  if (block.has.distance) { charts.push({title: `Distance (${block.distanceUnit})`, metrics: ['distance']}); compare.push({label: 'Distance', metric: 'distance'}); }
  if (block.has.time) { charts.push({title: 'Time (min)', metrics: ['time']}); compare.push({label: 'Time', metric: 'time'}); }
  if (block.series.length) charts.push({title: `Top set per main lift (${block.units})`, metrics: block.series.map(n => 'top:' + n)});
  for (const n of block.series) compare.push({label: n + ' top set', metric: 'top:' + n});
  for (const f of block.checkin.filter(c => c.type === 'number')) {
    charts.push({title: f.label + (f.unit ? ` (${f.unit})` : ''), metrics: ['checkin:' + f.id]});
    compare.push({label: f.label, metric: 'checkin:' + f.id});
  }
  const groups = new Map<string, {min: number; max: number; ids: string[]}>();
  for (const f of block.checkin.filter(c => c.type === 'scale')) {
    const min = f.min ?? 1, max = f.max ?? 5, key = `${min}–${max}`;
    if (!groups.has(key)) groups.set(key, {min, max, ids: []});
    groups.get(key)!.ids.push(f.id);
  }
  for (const [key, g] of groups) charts.push({title: `Recovery markers (${key})`, metrics: g.ids.map(id => 'checkin:' + id), range: {min: g.min, max: g.max}});
  for (const f of block.checkin.filter(c => c.type === 'scale')) compare.push({label: f.label, metric: 'checkin:' + f.id});
  return {charts, compare};
}
