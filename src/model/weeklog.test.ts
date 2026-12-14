import {describe, expect, test} from 'vitest';
import {planBlock} from './block';
import {logsOf} from './logs';
import type {Session, WeekLog} from './logs';
import {weekStats} from './stats';
import {testPlan} from './test-plan';
import {weekLiftTable} from './weeklog';

const plan = testPlan();
plan.days['w1-mon'] = {...plan.days['w1-mon'], items: (plan.days['w1-mon'] as {items: object[]}).items.map((it, i) =>
  i === 0 ? {...it, extra: [{id: 'speed', label: 'Bar speed', type: 'choice', options: ['Fast', 'Slow']}]} : it)} as typeof plan.days[string];
const b = planBlock('t', plan);
const logs = (sessions: Record<string, Session> = {}, weeks: Record<string, WeekLog> = {}) => logsOf(b, sessions, weeks);
const ticked = (w: string, r: string, rpe = '') => ({w, r, rpe, done: true});
const total1 = weekStats(b, logs(), 1).total;

describe('weekLiftTable', () => {
  test('a row per series trained this week, with its day and no best set until one is ticked', () => {
    const t = weekLiftTable(b, logs(), 1);
    expect(t.rows.map(r => [r.series, r.day, r.best])).toEqual([['Bench', 0, null], ['Row', 0, null]]);
    expect(weekLiftTable(b, logs(), 2).rows.map(r => r.series)).toEqual(['Bench']);
  });
  test('extra fields of tracked exercises become columns, filled from the best set\'s session', () => {
    const t = weekLiftTable(b, logs({'t~w1-mon': {sets: {bench: {'0': ticked('75', '5')}}, extra: {bench: {speed: 'Fast'}}}}), 1);
    expect(t.extraFields.map(f => f.id)).toEqual(['speed']);
    expect(t.rows[0]).toMatchObject({best: {w: 75, r: 5}, extras: ['Fast']});
    expect(t.rows[1].extras).toEqual(['']);
  });
  test('a week with no tracked series has no rows', () => {
    const p = testPlan(); p.days = {'w1-wed': p.days['w1-wed']};
    expect(weekLiftTable(planBlock('t', p), logs(), 1)).toEqual({extraFields: [], rows: []});
  });
});
