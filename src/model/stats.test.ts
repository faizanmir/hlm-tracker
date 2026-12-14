import {describe, expect, test} from 'vitest';
import {planBlock} from './block';
import type {TrainDay} from './block';
import {logsOf} from './logs';
import type {Session, WeekLog} from './logs';
import {bestFor, bestSet, dayProgress, maxEstimates, prevEntry, weekProgress, weekStats} from './stats';
import {testPlan} from './test-plan';

const b = planBlock('t', testPlan(), 'plan');
const logs = (sessions: Record<string, Session> = {}, weeks: Record<string, WeekLog> = {}) => logsOf(b, sessions, weeks);
const ticked = (w: string, r: string, rpe = '') => ({w, r, rpe, done: true});

describe('dayProgress', () => {
  test('counts prescribed sets, not optional ones', () => {
    expect(dayProgress(b, logs(), 1, 0)).toEqual({total: 4, done: 0});
  });
  test('counts ticked sets only', () => {
    const l = logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5'), '1': {w: '82.5'}}, row: {'0': ticked('60', '8')}}}});
    expect(dayProgress(b, l, 1, 0)).toEqual({total: 4, done: 2});
  });
  test('a ticked optional set does not add to done', () => {
    expect(dayProgress(b, logs({'t~w1-mon': {sets: {bench: {'2': ticked('50', '10')}}}}), 1, 0).done).toBe(0);
  });
  test('marking the session done ticks every set', () => {
    expect(dayProgress(b, logs({'t~w1-mon': {done: true}}), 1, 0)).toEqual({total: 4, done: 4});
  });
  test('a session with no sets logged yet counts nothing', () => {
    expect(dayProgress(b, logs({'t~w1-mon': {notes: 'felt good'}}), 1, 0)).toEqual({total: 4, done: 0});
  });
  test('a rest or recovery day is one item, done when the day is', () => {
    expect(dayProgress(b, logs(), 1, 2)).toEqual({total: 1, done: 0});
    expect(dayProgress(b, logs({'t~w1-wed': {done: true}}), 1, 2)).toEqual({total: 1, done: 1});
  });
});

test('weekProgress adds up the training days only', () => {
  const l = logs({'t~w1-mon': {done: true}, 't~w1-wed': {done: true}, 't~w1-thu': {sets: {run: {'0': {time: '30:00', dist: '5', done: true}}}}});
  expect(weekProgress(b, l, 1)).toEqual({t: 5, d: 5});
  expect(weekProgress(b, logs(), 2)).toEqual({t: 1, d: 0});
});

describe('bestFor', () => {
  test('the heaviest ticked set among matching exercises, with its reps and RPE as numbers', () => {
    const l = logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5', '7'), '1': ticked('85', '3', '8.5'), '2': {w: '120', r: '1'}}}}});
    const best = bestFor(b, l, 1, e => e.id === 'bench');
    expect(best).toMatchObject({w: 85, r: 3, rpe: 8.5});
    expect(best?.ex.id).toBe('bench');
  });
  test('unticked sets and sets without a numeric load are ignored', () => {
    const l = logs({'t~w1-mon': {sets: {bench: {'0': {w: '100', r: '5'}, '1': ticked('bar', '5')}}}});
    expect(bestFor(b, l, 1, () => true)).toBeNull();
  });
  test('missing reps or RPE come back as empty strings', () => {
    const l = logs({'t~w1-mon': {sets: {bench: {'0': {w: '80', done: true}}}}});
    expect(bestFor(b, l, 1, () => true)).toMatchObject({w: 80, r: '', rpe: ''});
  });
  test('bestSet matches by chart series across the week', () => {
    const l = logs({'t~w2-mon': {sets: {'bench-single': {'0': ticked('95', '1', '9')}}}});
    expect(bestSet(b, l, 2, 'Bench')?.w).toBe(95);
    expect(bestSet(b, l, 1, 'Bench')).toBeNull();
  });
});

describe('prevEntry', () => {
  const bench = (b.day(2, 0) as TrainDay).items[0];
  test('week 1 has no previous week', () => {
    expect(prevEntry(logs(), 1, 0, bench, 0)).toBeNull();
  });
  test('the same set on the same weekday a week earlier', () => {
    const l = logs({'t~w1-mon': {sets: {'bench-single': {'0': {w: '90', r: '1'}}}}});
    expect(prevEntry(l, 2, 0, bench, 0)).toEqual({w: '90', r: '1'});
    expect(prevEntry(l, 2, 0, bench, 1)).toBeNull();
  });
  test('a set with only RPE logged does not count', () => {
    const l = logs({'t~w1-mon': {sets: {'bench-single': {'0': {rpe: '8'}}}}});
    expect(prevEntry(l, 2, 0, bench, 0)).toBeNull();
  });
});

describe('weekStats', () => {
  test('nothing logged', () => {
    expect(weekStats(b, logs(), 1)).toEqual({total: 5, done: 0, pct: 0, vol: 0, dist: 0, mins: 0,
      top: {Bench: null, Row: null}, ck: {bw: null, sleep: null}});
  });
  test('volume counts ticked sets with a numeric load and whole-number reps', () => {
    const l = logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5'), '1': ticked('82.5', '3'), '2': {w: '50', r: '10'}},
      row: {'0': ticked('60', '8-10')}, dips: {'0': ticked('', '10')}}}});
    const st = weekStats(b, l, 1);
    expect(st.vol).toBe(Math.round(75 * 5 + 82.5 * 3));
    expect(st.top).toEqual({Bench: 82.5, Row: 60});
  });
  test('distance and time add up from ticked cardio sets', () => {
    const l = logs({'t~w1-thu': {sets: {run: {'0': {time: '25:30', dist: '5.25', done: true}}}}});
    expect(weekStats(b, l, 1)).toMatchObject({dist: 5.25, mins: 26});
  });
  test('check-in: number fields as numbers, scale fields as logged, text fields left out', () => {
    expect(weekStats(b, logs({}, {'t~w1': {bw: '81.4', sleep: 4, note: 'ok'}}), 1).ck).toEqual({bw: 81.4, sleep: 4});
    expect(weekStats(b, logs({}, {'t~w1': {bw: 'heavy'}}), 1).ck).toEqual({bw: null, sleep: null});
  });
  test('percent done is rounded', () => {
    const l = logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5')}}}});
    expect(weekStats(b, l, 1).pct).toBe(20);
  });
});

describe('maxEstimates', () => {
  test('null when no item estimates a reference value', () => {
    const plan = testPlan();
    delete (plan.days['w2-mon'] as {items: {estimate?: string}[]}).items[0].estimate;
    expect(maxEstimates(planBlock('t', plan, 'plan'), logs())).toBeNull();
  });
  test('without logs: the estimate weeks, the track name, and no numbers', () => {
    expect(maxEstimates(b, logs())).toEqual({weeks: [2], rows: [{label: 'Bench', best: null, estimate: null, change: null}]});
  });
  test('the heaviest ticked single, its estimated max and the change from the reference value', () => {
    const m = maxEstimates(b, logs({'t~w2-mon': {sets: {'bench-single': {'0': ticked('95', '1', '9')}}}}));
    expect(m?.rows[0]).toMatchObject({best: {w: 95, r: 1, rpe: 9}, estimate: 100, change: 0});
  });
  test('a single without RPE has no estimate', () => {
    const m = maxEstimates(b, logs({'t~w2-mon': {sets: {'bench-single': {'0': ticked('95', '1')}}}}));
    expect(m?.rows[0]).toMatchObject({best: {w: 95}, estimate: null, change: null});
  });
  test('no change when the reference value is empty', () => {
    const plan = testPlan();
    plan.refs!.bench.value = null;
    const m = maxEstimates(planBlock('t', plan, 'plan'), logs({'t~w2-mon': {sets: {'bench-single': {'0': ticked('95', '1', '8.5')}}}}));
    expect(m?.rows[0]).toMatchObject({estimate: 102.5, change: null});
  });
});
