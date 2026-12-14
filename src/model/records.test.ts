import {describe, expect, test} from 'vitest';
import type {Plan} from '../../program.js';
import {planBlock} from './block';
import {logsOf} from './logs';
import type {Session} from './logs';
import {liftRecords, trackSets} from './records';

// Two blocks with a Bench track: the first in January, the second in March.
const plan = (name: string, start: string, units: 'kg' | 'lb' = 'kg'): Plan => ({
  version: 2, name, start, weeks: 2, units,
  days: {
    'w1-mon': {type: 'train', items: [
      {id: 'bench', name: 'Bench', track: 'Bench', sets: [{load: 100, reps: 5}, {load: 100, reps: 5}]},
      {id: 'cgbp', name: 'Close grip', track: 'Bench', sets: [{load: 80, reps: 8}]},
      {id: 'squat', name: 'Squat', track: 'Squat', sets: [{load: 140, reps: 5}]}]},
    'w2-mon': {type: 'train', items: [{id: 'bench', name: 'Bench', track: 'Bench', sets: [{load: 105, reps: 3}]}]},
  },
});
const set = (w: string, r: string, done = true) => ({w, r, done});
const source = (id: string, p: Plan, sessions: Record<string, Session>) => {
  const block = planBlock(id, p);
  const prefixed = Object.fromEntries(Object.entries(sessions).map(([k, v]) => [`${id}~${k}`, v]));
  return {block, logs: logsOf(block, prefixed, {})};
};

const jan = source('jan', plan('January', '2027-01-04'), {
  'w1-mon': {sets: {bench: {'0': set('100', '5'), '1': set('102.5', '5', false)}, cgbp: {'0': set('80', '8')}, squat: {'0': set('140', '5')}}},
  'w2-mon': {sets: {bench: {'0': set('105', '3')}}},
});
const mar = source('mar', plan('March', '2027-03-01'), {
  'w1-mon': {sets: {bench: {'0': set('100', '5'), '1': set('102.5', '5')}}},
  'w2-mon': {sets: {bench: {'0': set('', '3'), '1': set('110', '30s')}}},
});

describe('liftRecords', () => {
  test('one best per rep count across every block, fewest reps first', () => {
    const r = liftRecords([jan, mar], 'Bench');
    expect(r.map(x => [x.reps, x.load, x.blockName])).toEqual([[3, 105, 'January'], [5, 102.5, 'March'], [8, 80, 'January']]);
  });

  test('says when and where: date, block, week and day', () => {
    const five = liftRecords([jan, mar], 'Bench').find(x => x.reps === 5)!;
    expect(five).toMatchObject({blockId: 'mar', week: 1, day: 0, units: 'kg'});
    expect(five.date).toEqual(new Date(2027, 2, 1));
  });

  test('a tie keeps the first time the load was lifted', () => {
    const r = liftRecords([mar, jan], 'Bench').filter(x => x.reps === 5);
    expect(r).toHaveLength(1);
    expect(r[0].load).toBe(102.5);
    const tie = liftRecords([jan, source('apr', plan('April', '2027-04-05'), {'w1-mon': {sets: {bench: {'0': set('105', '3')}}}})], 'Bench');
    expect(tie.find(x => x.reps === 3)!.blockName).toBe('January');
  });

  test('unticked sets, missing loads and reps that are not a whole number are left out', () => {
    const sets = trackSets([jan, mar], 'Bench');
    expect(sets.some(x => x.blockId === 'jan' && x.load === 102.5)).toBe(false);
    expect(sets.some(x => x.blockId === 'mar' && x.week === 2)).toBe(false);
  });

  test('blocks in other units are kept apart, not converted', () => {
    const lb = source('lb', plan('Pounds', '2027-05-03', 'lb'), {'w1-mon': {sets: {bench: {'0': set('235', '5')}}}});
    const five = liftRecords([jan, mar, lb], 'Bench').filter(x => x.reps === 5);
    expect(five.map(x => [x.load, x.units])).toEqual([[102.5, 'kg'], [235, 'lb']]);
  });

  test('a track with no logged sets, or no blocks at all, has no records', () => {
    expect(liftRecords([jan, mar], 'Deadlift')).toEqual([]);
    expect(liftRecords([], 'Bench')).toEqual([]);
  });

  test('other tracks are not mixed in', () => {
    expect(liftRecords([jan], 'Squat').map(x => [x.reps, x.load])).toEqual([[5, 140]]);
  });
});
