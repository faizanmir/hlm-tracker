// The shared plan model: version 2 validation, load resolution and the version 1 upgrade.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateProgram, validatePlanV2, resolveLoad, upgradeV1, estimateMax, CLASSIC_CHECKIN, CLASSIC_RPE} from '../program.js';

const plan = () => ({
  version: 2, name: 'Base', start: '2027-01-04', weeks: 2, units: 'kg', rounding: 2.5, distanceUnit: 'km',
  refs: {squat_tm: {name: 'Squat TM', value: 130}, row_max: {name: 'Row max', value: null}},
  rpeTable: [{rpe: 8, pct: 0.922}, {rpe: 9, pct: 0.955}],
  sections: [{title: 'Rules', items: ['No grinders.']}],
  checkin: [{id: 'bw', label: 'Bodyweight', type: 'number', unit: 'kg'}, {id: 'energy', label: 'Energy', type: 'scale', min: 1, max: 5}],
  days: {
    'w1-mon': {type: 'train', items: [
      {id: 'squat', name: 'Squat', track: 'Squat', estimate: 'squat_tm', extra: [{id: 'speed', label: 'Bar speed', type: 'choice', options: ['Fast', 'Slow']}],
        sets: [{load: {pct: 0.75, of: 'squat_tm'}, reps: 5}, {load: {pct: 0.75, of: 'squat_tm', plus: 5}, reps: 3, opt: true}]},
      {id: 'dips', name: 'Dips', sets: [{load: 'Bodyweight', reps: '8-10'}]},
    ]},
    'w1-wed': {type: 'train', items: [{id: 'run', name: 'Easy run', fields: ['time', 'distance', 'rpe'], sets: [{time: 1800, distance: 5, rpe: 6}]}]},
    'w1-sun': {type: 'rest', text: 'Walk.'},
  },
});

test('a complete version 2 plan with strength and cardio work is valid', () => {
  assert.deepEqual(validateProgram('base', plan()), []);
});

test('every problem is reported, with where it is', () => {
  const p = plan();
  p.units = 'stone'; p.rounding = 0; p.start = '2027-01-05';
  p.refs.bad = {name: 'Bad', value: -3};
  p.checkin.push({id: 'bw', label: 'Again', type: 'number'});
  p.days['w1-mon'].items[0].sets[0].load = {pct: 0.7, of: 'bench_tm'};
  p.days['w1-wed'].items[0].sets[0].load = 100;
  p.days['w3-mon'] = {type: 'rest'};
  const e = validatePlanV2('base', p).join('\n');
  for (const want of ['units must be kg or lb', 'rounding must be', 'start must be a Monday', 'refs.bad: value', 'duplicate id bw',
    'load refers to "bench_tm"', "load is not in this exercise's fields", 'w3-mon: week is outside'])
    assert.ok(e.includes(want), `missing "${want}" in:\n${e}`);
});

test('estimate needs a known ref and an rpeTable', () => {
  const p = plan(); delete p.rpeTable;
  assert.match(validatePlanV2('base', p).join(), /estimate needs an rpeTable/);
  const q = plan(); q.days['w1-mon'].items[0].estimate = 'nope';
  assert.match(validatePlanV2('base', q).join(), /estimate refers to "nope"/);
});

test('a choice extra field needs options', () => {
  const p = plan(); p.days['w1-mon'].items[0].extra = [{id: 'speed', label: 'Bar speed', type: 'choice'}];
  assert.match(validatePlanV2('base', p).join(), /options for a choice/);
});

test('resolveLoad: numbers and text pass through, percent loads round to the plan step and add plus', () => {
  const p = plan();
  assert.equal(resolveLoad(100, p), 100);
  assert.equal(resolveLoad('RPE 8', p), 'RPE 8');
  assert.equal(resolveLoad({pct: 0.75, of: 'squat_tm'}, p), 97.5);
  assert.equal(resolveLoad({pct: 0.75, of: 'squat_tm', plus: 5}, p), 102.5);
  assert.equal(resolveLoad({pct: 0.8, of: 'row_max'}, p), null, 'unknown ref value');
  assert.equal(resolveLoad({pct: 0.73, of: 'squat_tm'}, {...p, rounding: 5, units: 'lb'}), 95);
});

test('upgradeV1 keeps every load identical and adds the classic check-in and bar-speed fields', () => {
  const v1 = {name: 'Next', start: '2026-12-21', weeks: 1, notes: 'Base build.', warmup: ['Bike 5 min'],
    weekMeta: {1: {label: 'Base', ph: 'vol'}},
    days: {'w1-mon': {type: 'train', title: 'Upper', items: [
      {id: 'bench', name: 'Bench Press', lift: 'bench', main: true, rpe: '7', sets: [{load: {pct: 0.775, of: 'bench'}, reps: 5}, {load: {pct: 0.95, of: 'bench', plus: 2.5}, reps: 1, opt: true}]},
      {id: 'row', name: 'Row', sets: [{load: 'RPE 8', reps: 10}, {load: 60, reps: 10}]}]},
    'w1-wed': {type: 'recovery', text: 'LISS'}}};
  const orm = {s: 142.5, b: 120, d: 205};
  const v2 = upgradeV1(v1, orm);
  assert.deepEqual(validateProgram('next', v2), []);
  const mr = x => Math.round(x / 2.5) * 2.5;
  const sets = v2.days['w1-mon'].items[0].sets;
  assert.equal(resolveLoad(sets[0].load, v2), mr(120 * 0.775));
  assert.equal(resolveLoad(sets[1].load, v2), mr(120 * 0.95) + 2.5);
  assert.equal(sets[1].opt, true);
  assert.equal(resolveLoad(v2.days['w1-mon'].items[1].sets[0].load, v2), 'RPE 8');
  assert.equal(v2.days['w1-mon'].items[0].track, 'Bench');
  assert.equal(v2.days['w1-mon'].items[0].extra[0].id, 'speed');
  assert.equal(v2.days['w1-mon'].items[1].track, undefined);
  assert.deepEqual(v2.checkin, CLASSIC_CHECKIN);
  assert.deepEqual(v2.sections, [{title: 'Notes', items: ['Base build.']}]);
  assert.equal(v2.days['w1-wed'].text, 'LISS');
});

test('version 1 programs are still validated as before', () => {
  assert.match(validateProgram('x', {name: 'X', start: '2026-12-21', weeks: 1, days: {'w1-mon': {type: 'train', items: [{id: 'a', name: 'A', sets: [{load: {pct: 0.5, of: 'curl'}, reps: 5}]}]}}}).join(), /percent load needs pct/);
});

test('upgradeV1 turns heavy singles on a main lift into a max estimate with the classic RPE chart', () => {
  const v1 = {name: 'T', start: '2026-12-21', weeks: 1, days: {'w1-mon': {type: 'train', items: [
    {id: 'bench-single', name: 'Bench singles', lift: 'bench', main: true, singles: true, sets: [{load: {pct: 0.9, of: 'bench'}, reps: 1}]}]}}};
  const v2 = upgradeV1(v1, {s: 140, b: 120, d: 200});
  assert.deepEqual(validateProgram('t', v2), []);
  assert.equal(v2.days['w1-mon'].items[0].estimate, 'bench');
  assert.deepEqual(v2.rpeTable, CLASSIC_RPE);
  assert.equal(upgradeV1({...v1, days: {'w1-mon': {type: 'rest'}}}, {s: 1, b: 1, d: 1}).rpeTable, undefined);
});

test('estimateMax uses the highest table RPE at or below the logged RPE and rounds to the plan step', () => {
  const p = {rounding: 2.5, rpeTable: [{rpe: 9, pct: 0.955}, {rpe: 8, pct: 0.922}, {rpe: 10, pct: 1}]};
  assert.equal(estimateMax(110, 9, p), Math.round(110 / 0.955 / 2.5) * 2.5);
  assert.equal(estimateMax(110, 8.7, p), Math.round(110 / 0.922 / 2.5) * 2.5);
  assert.equal(estimateMax(110, 10, p), 110);
  assert.equal(estimateMax(110, 6, p), null, 'below the table');
});

// Firestore rejects a list directly inside a list, so a plan that holds one could never be saved.
test('a plan with a list directly inside a list is rejected, naming where', () => {
  const p = plan(); p.rpeTable = [[8, 0.922], [9, 0.955]];
  const errors = validatePlanV2('base', p).join(' | ');
  assert.match(errors, /rpeTable\[0\]: a list directly inside a list can't be stored/);
  assert.match(errors, /rpeTable must be a list of \{rpe, pct\}/);
});

test('every plan upgradeV1 produces can be stored in Firestore', () => {
  const v1 = {name: 'Old', start: '2027-01-04', weeks: 1, days: {'w1-mon': {type: 'train', items: [
    {id: 'bench-single', name: 'Bench singles', lift: 'bench', main: true, singles: true, sets: [{load: {pct: 0.9, of: 'bench'}, reps: 1, rpe: '7-8'}]}]}}};
  const v2 = upgradeV1(v1, {s: 100, b: 100, d: 100});
  assert.ok(v2.rpeTable.length > 0);
  assert.deepEqual(validateProgram('t', v2), []);
  assert.ok(!JSON.stringify(v2).match(/\[\s*\[/), 'no list directly inside a list');
});

test('views listing charts and compare rows are valid', () => {
  const p = {...plan(), views: {
    charts: [{title: 'Volume', metrics: ['volume']}, {title: 'Squat', metrics: ['top:Squat']},
      {title: 'Recovery', metrics: ['checkin:energy', 'checkin:bw'], range: {min: 1, max: 5}}],
    compare: [{label: 'Sets done', metric: 'sets'}, {label: 'Energy', metric: 'checkin:energy'}]}};
  assert.deepEqual(validateProgram('base', p), []);
});

test('views with unknown metrics, missing check-in fields or mixed totals are rejected, naming where', () => {
  const p = {...plan(), views: {
    charts: [{title: 'Mixed', metrics: ['volume', 'top:Squat']}, {metrics: ['sets']}, {title: 'Bad', metrics: ['speed']},
      {title: 'Range', metrics: ['checkin:energy'], range: {min: 5, max: 1}}],
    compare: [{label: 'Mood', metric: 'checkin:mood'}, {metric: 'sets'}]}};
  assert.deepEqual(validateProgram('base', p), [
    "views chart 1: a weekly total (sets, volume, distance, time) must be the chart's only metric",
    'views chart 2: title is required',
    'views chart 3: speed: must be sets, volume, distance, time, top:<track> or checkin:<id>',
    'views chart 4: range must be {min, max} with min below max',
    'views compare row 1: checkin:mood: no check-in field with that id',
    'views compare row 2: label is required',
  ]);
});

test('views must be an object with lists', () => {
  assert.deepEqual(validateProgram('base', {...plan(), views: []}), ['views must be an object']);
  assert.deepEqual(validateProgram('base', {...plan(), views: {charts: {}, compare: 'x'}}), ['views.charts must be a list', 'views.compare must be a list']);
});

test('a plan with final loads needs no rounding; one with percent loads does', () => {
  const finalLoads = plan();
  delete finalLoads.rounding; delete finalLoads.refs; delete finalLoads.rpeTable;
  finalLoads.days['w1-mon'].items[0] = {id: 'squat', name: 'Squat', track: 'Squat', sets: [{load: 97.5, reps: 5}]};
  assert.deepEqual(validateProgram('base', finalLoads), []);
  const percent = plan();
  delete percent.rounding;
  assert.deepEqual(validateProgram('base', percent), ['rounding must be a number above 0, e.g. 2.5']);
});
