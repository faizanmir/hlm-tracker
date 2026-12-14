import {describe, expect, test} from 'vitest';
import {planBlock} from './block';
import type {WeekStats} from './stats';
import {testPlan} from './test-plan';
import {builtInViews, chartViews, metricValue, parseMetric, planViews} from './views';

const block = planBlock('t', testPlan(), 'plan');
const week = (over: Partial<WeekStats> = {}): WeekStats => ({total: 10, done: 0, pct: 0, vol: 0, dist: 0, mins: 0, top: {}, ck: {}, ...over});

test('metrics parse into totals, tracks and check-in fields', () => {
  expect(['sets', 'top:Bench press', 'checkin:bw'].map(parseMetric)).toEqual([{kind: 'sets'}, {kind: 'top', track: 'Bench press'}, {kind: 'checkin', id: 'bw'}]);
});

describe('metricValue', () => {
  test('a week with nothing logged has no value', () => {
    for (const m of ['sets', 'volume', 'distance', 'time', 'top:Bench', 'checkin:bw']) expect(metricValue(parseMetric(m), week())).toBeNull();
  });
  test('values from the week stats; check-in text that is a number counts', () => {
    const x = week({done: 4, pct: 40, vol: 1200, top: {Bench: 80}, ck: {bw: 81, sleep: '4', note: 'ok'}});
    expect(['sets', 'volume', 'top:Bench', 'checkin:bw', 'checkin:sleep', 'checkin:note'].map(m => metricValue(parseMetric(m), x))).toEqual([40, 1200, 80, 81, 4, null]);
  });
});

describe('chartViews', () => {
  test('a total is a bar chart formatted for its metric', () => {
    const [sets, vol] = chartViews(block, {charts: [{title: 'S', metrics: ['sets']}, {title: 'V', metrics: ['volume']}]});
    expect(sets.type === 'bar' && sets.fmt(40)).toBe('40%');
    expect(vol.type === 'bar' && vol.fmt(12345)).toBe('12.3 t');
  });
  test('lines are named after the track or the check-in label and coloured by position', () => {
    const [c] = chartViews(block, {charts: [{title: 'L', metrics: ['top:Bench', 'top:Row'], range: {min: 0, max: 200}}]});
    expect(c).toMatchObject({type: 'line', range: [0, 200], lines: [{name: 'Bench', color: 'var(--vol)'}, {name: 'Row', color: 'var(--int)'}]});
    const [one] = chartViews(block, {charts: [{title: 'BW', metrics: ['checkin:bw']}]});
    expect(one).toMatchObject({lines: [{name: 'Bodyweight', color: 'var(--ink)'}]});
  });
  test('a plan with no charts draws none', () => expect(chartViews(block, {compare: []})).toEqual([]));
});

describe('planViews', () => {
  test('the plan\'s own views win', () => {
    const p = testPlan(); p.views = {charts: [{title: 'Only this', metrics: ['sets']}]};
    expect(planViews(planBlock('t', p, 'plan'))).toEqual(p.views);
  });
  test('without views, the charts and rows the app has always shown', () => {
    const v = planViews(block);
    expect(v).toEqual(builtInViews(block));
    expect(v.charts!.map(c => c.title)).toEqual(['Sets done', 'Volume (kg × reps)', 'Distance (km)', 'Time (min)', 'Top set per main lift (kg)', 'Bodyweight (kg)', 'Recovery markers (1–5)']);
    expect(v.compare!.map(r => r.metric)).toEqual(['sets', 'volume', 'distance', 'time', 'top:Bench', 'top:Row', 'checkin:bw', 'checkin:sleep']);
  });
});
