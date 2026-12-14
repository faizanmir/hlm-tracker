import {describe, expect, test} from 'vitest';
import {planBlock} from './block';
import {logsOf} from './logs';
import type {Session, WeekLog} from './logs';
import {weekStats} from './stats';
import {testPlan} from './test-plan';
import {weekLiftTable, weekPraise} from './weeklog';

const plan = testPlan();
plan.days['w1-mon'] = {...plan.days['w1-mon'], items: (plan.days['w1-mon'] as {items: object[]}).items.map((it, i) =>
  i === 0 ? {...it, extra: [{id: 'speed', label: 'Bar speed', type: 'choice', options: ['Fast', 'Slow']}]} : it)} as typeof plan.days[string];
const b = planBlock('t', plan, 'plan');
const logs = (sessions: Record<string, Session> = {}, weeks: Record<string, WeekLog> = {}) => logsOf(b, sessions, weeks);
const ticked = (w: string, r: string, rpe = '') => ({w, r, rpe, done: true});
const total1 = weekStats(b, logs(), 1).total;

describe('weekPraise', () => {
  test('a future week with nothing logged has not started', () => {
    expect(weekPraise(b, logs(), 2, 1)).toEqual({big: "Week 2 hasn't started yet.", lines: []});
  });
  test('a current or past week with nothing logged points to the Train tab', () => {
    expect(weekPraise(b, logs(), 1, 1).big).toBe('Nothing logged for this week yet.');
    expect(weekPraise(b, logs(), 1, 5).lines).toEqual(['Fill in your sets on the Train tab and this card adds them up.']);
  });
  test('a few sets: counts them toward the end of the block, with the volume', () => {
    const p = weekPraise(b, logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5')}}}}), 1, 1);
    expect(p.big).toBe('1 sets done this week. Every one counts toward week 2.');
    expect(p.lines).toEqual(['You moved 375 kg in total.']);
  });
  test('every set done is a complete week', () => {
    const all = {sets: {bench: {'0': ticked('75', '5'), '1': ticked('82.5', '3'), '2': ticked('50', '10')}, row: {'0': ticked('60', '8')}, dips: {'0': ticked('0', '8')}}};
    const s = weekStats(b, logs({'t~w1-mon': all, 't~w1-thu': {sets: {run: {'0': {time: '30:00', dist: '5', done: true}}}}}), 1);
    const p = weekPraise(b, logs({'t~w1-mon': all, 't~w1-thu': {sets: {run: {'0': {time: '30:00', dist: '5', done: true}}}}}), 1, 1);
    expect(s.done).toBe(total1);
    expect(p.big).toBe(`All ${total1} sets done. A complete week.`);
    expect(p.lines).toContain('You covered 5 km.');
  });
  test('more volume and a heavier top set than last week are praised', () => {
    const p = weekPraise(b, logs({'t~w1-mon': {sets: {bench: {'0': ticked('80', '1')}}}, 't~w2-mon': {sets: {'bench-single': {'0': ticked('95', '1')}}}}), 2, 2);
    expect(p.lines).toContain("That's 19% more volume than week 1.");
    expect(p.lines).toContain('Bench top set up 15 kg on last week.');
  });
  test('a fully logged check-in is praised; text fields are not required', () => {
    const p = weekPraise(b, logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5')}}}}, {'t~w1': {bw: '80', sleep: 4}}), 1, 1);
    expect(p.lines).toContain('Recovery fully logged. That keeps the plan honest.');
  });
});

describe('weekLiftTable', () => {
  test('a row per series with a target this week, with its day and target (null while its reference value is empty)', () => {
    const t = weekLiftTable(b, logs(), 1);
    expect(t.rows.map(r => [r.series, r.day, r.target, r.best])).toEqual([['Bench', 0, 82.5, null], ['Row', 0, null, null]]);
  });
  test('a singles day has no numeric target', () => {
    expect(weekLiftTable(b, logs(), 2).rows.map(r => [r.series, r.target])).toEqual([['Bench', null]]);
  });
  test('extra fields of tracked exercises become columns, filled from the best set\'s session', () => {
    const t = weekLiftTable(b, logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5')}}, extra: {bench: {speed: 'Fast'}}}}), 1);
    expect(t.extraFields.map(f => f.id)).toEqual(['speed']);
    expect(t.rows[0]).toMatchObject({best: {w: 75, r: 5}, extras: ['Fast']});
    expect(t.rows[1].extras).toEqual(['']);
  });
  test('a week with no tracked series has no rows', () => {
    const p = testPlan(); p.days = {'w1-wed': p.days['w1-wed']};
    expect(weekLiftTable(planBlock('t', p, 'plan'), logs(), 1)).toEqual({extraFields: [], rows: []});
  });
});
