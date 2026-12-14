import {expect, test} from 'vitest';
import {planBlock} from './block';
import {compareRows} from './compare';
import type {WeekStats} from './stats';
import {testPlan} from './test-plan';

const block = planBlock('t', testPlan());
const week = (over: Partial<WeekStats> = {}): WeekStats => ({total: 10, done: 0, pct: 0, vol: 0, dist: 0, mins: 0, top: {}, ck: {}, ...over});
const builtIn = [{label: 'Sets done', metric: 'sets'}, {label: 'Volume', metric: 'volume'}, {label: 'Distance', metric: 'distance'},
  {label: 'Time', metric: 'time'}, {label: 'Bench top set', metric: 'top:Bench'}, {label: 'Row top set', metric: 'top:Row'},
  {label: 'Bodyweight', metric: 'checkin:bw'}, {label: 'Sleep', metric: 'checkin:sleep'}];
const rowOf = (stats: WeekStats[], label: string) => compareRows(block, stats, builtIn).find(r => r.label === label)!;

test('one row per listed metric, in the listed order', () => {
  expect(compareRows(block, [week(), week()], builtIn).map(r => r.label))
    .toEqual(['Sets done', 'Volume', 'Distance', 'Time', 'Bench top set', 'Row top set', 'Bodyweight', 'Sleep']);
});

test('a week without a value has no cell', () => {
  expect(rowOf([week(), week({vol: 500})], 'Volume').cells).toEqual([null, {text: '500 kg'}]);
});

test('sets done shows done/total with the percentage, and never a change', () => {
  const r = rowOf([week({done: 5, pct: 50}), week({done: 8, pct: 80})], 'Sets done');
  expect(r.cells).toEqual([{text: '5/10', sub: '50%'}, {text: '8/10', sub: '80%'}]);
});

test('the change is from the last week that has a value, skipping gaps', () => {
  const r = rowOf([week({top: {Bench: 80}}), week(), week({top: {Bench: 85}})].map(x => ({...x})), 'Bench top set');
  expect(r.cells[2]).toEqual({text: '85 kg', delta: {text: '▲ +5 kg', up: true}});
});

test('a decrease is shown down and not as progress; no change shows nothing', () => {
  const r = rowOf([week({vol: 2000}), week({vol: 1500}), week({vol: 1500})], 'Volume');
  expect(r.cells[1]?.delta).toEqual({text: '▼ 500 kg', up: false});
  expect(r.cells[2]?.delta).toBeUndefined();
  expect(r.cells[0]?.text).toBe('2.0 t');
});

test('a bodyweight increase is not marked as progress', () => {
  const r = rowOf([week({ck: {bw: 80}}), week({ck: {bw: 80.5}})], 'Bodyweight');
  expect(r.cells[1]).toEqual({text: '80.5 kg', delta: {text: '▲ +0.5 kg', up: false}});
});

test('scale values show out of the top of the range, also when stored as text', () => {
  const r = rowOf([week({ck: {sleep: 3}}), week({ck: {sleep: '4'}})], 'Sleep');
  expect(r.cells).toEqual([{text: '3/5'}, {text: '4/5', delta: {text: '▲ +1', up: true}}]);
});

test('distance and time in their units', () => {
  const s = [week({dist: 5, mins: 30}), week({dist: 7.25, mins: 45})];
  expect(rowOf(s, 'Distance').cells[1]).toEqual({text: '7.25 km', delta: {text: '▲ +2.25 km', up: true}});
  expect(rowOf(s, 'Time').cells[1]).toEqual({text: '45 min', delta: {text: '▲ +15 min', up: true}});
});

test('the plan chooses the rows, their labels and their order', () => {
  const rows = compareRows(block, [week({ck: {sleep: 3}, top: {Bench: 80}})], [{label: 'Sleep score', metric: 'checkin:sleep'}, {label: 'Bench', metric: 'top:Bench'}]);
  expect(rows.map(r => [r.label, r.cells[0]?.text])).toEqual([['Sleep score', '3/5'], ['Bench', '80 kg']]);
});

test('a track nothing was logged for shows empty cells', () => {
  expect(compareRows(block, [week(), week()], [{label: 'Squat', metric: 'top:Squat'}])[0].cells).toEqual([null, null]);
});
