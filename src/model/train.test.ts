import {describe, expect, test} from 'vitest';
import {planBlock} from './block';
import type {BlockItem, TrainDay} from './block';
import {logsOf} from './logs';
import type {Session} from './logs';
import {testPlan} from './test-plan';
import {dayEstimate, plainText, prescription, prevLine, setInputSpec, setTarget, targetSeg, tickFragment} from './train';

const b = planBlock('t', testPlan(), 'plan');
const items = (w: number, d: number) => (b.day(w, d) as TrainDay).items;
const ex = (id: string): BlockItem => [...items(1, 0), ...items(1, 3), ...items(2, 0)].find(x => x.id === id)!;
const logs = (sessions: Record<string, Session> = {}) => logsOf(b, sessions, {});

describe('targetSeg', () => {
  test('a numeric load is bold when asked', () => expect(targetSeg(b, ex('bench').sets[0], 'load', true)).toEqual({text: '75', strong: true}));
  test('a percentage of an unset reference value is named', () => expect(targetSeg(b, ex('row').sets[0], 'load', true)).toEqual({text: '70% Row max'}));
  test('text is shown as is, never bold', () => expect(targetSeg(b, ex('dips').sets[0], 'load', true)).toEqual({text: 'Bodyweight'}));
  test('time as m:ss', () => expect(targetSeg(b, ex('run').sets[0], 'time', false)).toEqual({text: '30:00'}));
  test('nothing prescribed gives nothing', () => expect(targetSeg(b, ex('run').sets[0], 'load', true)).toBeNull());
});

describe('setTarget', () => {
  test('strength: load × reps, load bold', () => {
    expect(setTarget(b, ex('bench'), ex('bench').sets[1])).toEqual([{text: '82.5', strong: true}, {text: ' × '}, {text: '3'}]);
  });
  test('time and distance with the distance unit', () => {
    expect(plainText(setTarget(b, ex('run'), ex('run').sets[0]))).toBe('30:00 · 5 km');
  });
});

describe('prescription', () => {
  test('different loads are a ramp', () => expect(plainText(prescription(b, ex('bench')))).toBe('3 × 5/3/10 · ramp'));
  test('one numeric load is bold with its unit', () => {
    const e = {...ex('bench'), sets: [ex('bench').sets[0], ex('bench').sets[0]]};
    expect(prescription(b, e)).toEqual([{text: '2 × 5'}, {text: ' · '}, {text: '75 kg', strong: true}]);
  });
  test('one text load as written', () => expect(plainText(prescription(b, ex('dips')))).toBe('1 × 8-10 · Bodyweight'));
  test('singles', () => expect(plainText(prescription(b, ex('bench-single')))).toBe('up to 1 singles'));
  test('time and distance work', () => expect(plainText(prescription(b, ex('run')))).toBe('1 × 30:00 · 5 km'));
  test('the exercise RPE is appended', () => expect(plainText(prescription(b, {...ex('dips'), rpe: '8'}))).toBe('1 × 8-10 · Bodyweight · RPE 8'));
});

describe('setInputSpec', () => {
  test('a numeric prescription is the placeholder', () => {
    expect(setInputSpec(b, ex('bench'), ex('bench').sets[0], 'load', 0)).toEqual({key: 'w', placeholder: '75', inputMode: 'decimal', label: 'Bench set 1 weight'});
  });
  test('without one, the unit; reps as written', () => {
    expect(setInputSpec(b, ex('row'), ex('row').sets[0], 'load', 0).placeholder).toBe('kg');
    expect(setInputSpec(b, ex('dips'), ex('dips').sets[0], 'reps', 0)).toMatchObject({placeholder: '8-10', inputMode: 'numeric', label: 'set 1 reps'});
  });
  test('time and RPE', () => {
    expect(setInputSpec(b, ex('run'), ex('run').sets[0], 'time', 0)).toMatchObject({key: 'time', placeholder: '30:00', inputMode: 'text'});
    expect(setInputSpec(b, ex('run'), ex('run').sets[0], 'rpe', 0)).toMatchObject({key: 'rpe', placeholder: 'RPE'});
  });
});

describe('tickFragment', () => {
  test('ticking an empty set logs the numeric prescription, never RPE', () => {
    expect(tickFragment(ex('bench'), ex('bench').sets[0], {})).toEqual({done: true, w: '75', r: '5'});
    expect(tickFragment(ex('run'), ex('run').sets[0], {})).toEqual({done: true, time: '30:00', dist: '5'});
  });
  test('values already typed are kept', () => expect(tickFragment(ex('bench'), ex('bench').sets[0], {w: '77.5'})).toEqual({done: true, r: '5'}));
  test('text prescriptions are not logged', () => expect(tickFragment(ex('dips'), ex('dips').sets[0], {})).toEqual({done: true}));
  test('unticking only unticks', () => expect(tickFragment(ex('bench'), ex('bench').sets[0], {done: true, w: '75'})).toEqual({done: false}));
});

describe('prevLine', () => {
  const prev = {w: '100', r: '5', rpe: '8'};
  test('last week as kg × reps with its RPE', () => {
    expect(prevLine(b, ex('bench'), 2, prev, {})).toEqual({label: 'Last week (W1): ', main: '100 × 5', rpe: ' @ 8', change: null});
  });
  test('heavier or lighter load', () => {
    expect(prevLine(b, ex('bench'), 2, prev, {w: '102.5'}).change).toEqual({text: '▲ +2.5 kg', up: true});
    expect(prevLine(b, ex('bench'), 2, prev, {w: '95'}).change).toEqual({text: '▼ 5 kg', up: false});
  });
  test('same load, more reps', () => expect(prevLine(b, ex('bench'), 2, prev, {w: '100', r: '6'}).change).toEqual({text: '▲ +1 reps', up: true}));
  test('same load and reps is matched', () => expect(prevLine(b, ex('bench'), 2, prev, {w: '100', r: '5'}).change).toBe('matched'));
  test('time and distance work lists the values with the unit', () => {
    expect(prevLine(b, ex('run'), 2, {time: '31:00', dist: '5'}, {})).toMatchObject({main: '31:00 · 5 km', change: null});
  });
});

describe('dayEstimate', () => {
  test('without a ticked single there is no estimate yet', () => {
    expect(dayEstimate(b, logs(), 2, 'bench', ex('bench-single'))).toEqual({title: 'Bench', best: null, estimate: null, rpeRange: [8, 9], diff: null});
  });
  test('a single with RPE gives an estimate and the difference from the reference value', () => {
    const e = dayEstimate(b, logs({'t~w2-mon': {sets: {'bench-single': {'0': {w: '95', r: '1', rpe: '8.5', done: true}}}}}), 2, 'bench', ex('bench-single'));
    expect(e).toMatchObject({estimate: 102.5, diff: 2.5});
  });
});
