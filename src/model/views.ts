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

/** The charts and Compare rows the block shows: only what the plan lists. */
export function planViews(block: Block): PlanViews {
  return block.plan.views || {};
}
