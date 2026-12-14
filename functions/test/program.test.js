// The shared plan model: version 2 validation, load resolution and the version 1 upgrade.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {validateProgram, validatePlanV2, strictPlanErrors, parsePlanJSON, PLAN_TEMPLATE, profileErrors, templateErrors} from '../program.js';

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

test('rest is whole seconds from 0 to 1800, on an exercise or on one set', () => {
  const p = plan();
  p.days['w1-mon'].items[0].rest = 180;
  p.days['w1-mon'].items[0].sets[0].rest = 0;
  p.days['w1-mon'].items[1].sets[0].rest = 1800;
  assert.deepEqual(validatePlanV2('base', p), []);
  for (const bad of [-1, 1801, 90.5, '3 min', null]) {
    const q = plan();
    q.days['w1-mon'].items[0].rest = bad;
    q.days['w1-mon'].items[1].sets[0].rest = bad;
    const e = validatePlanV2('base', q).join('\n');
    if (bad === null) { assert.equal(e, '', 'null means no rest time'); continue; }
    assert.match(e, /w1-mon exercise 1: rest must be a whole number of seconds from 0 to 1800/, String(bad));
    assert.match(e, /w1-mon exercise 2 set 1: rest must be a whole number of seconds from 0 to 1800/, String(bad));
  }
});

test('daily readiness fields take the same shape and checks as the check-in, named readiness', () => {
  const p = plan();
  p.readiness = [{id: 'energy', label: 'Energy', type: 'scale', min: 1, max: 5}, {id: 'note', label: 'Anything off?', type: 'text'}];
  assert.deepEqual(validatePlanV2('base', p), []);
  p.readiness = [{id: 'energy', label: 'Energy', type: 'scale', min: 1, max: 20}, {id: 'energy', label: '', type: 'slider'}];
  const e = validatePlanV2('base', p).join('\n');
  for (const want of ['readiness field 1: a scale needs whole-number min < max', 'readiness field 2: duplicate id energy',
    'readiness field 2: label is required', 'readiness field 2: type must be number, scale or text'])
    assert.ok(e.includes(want), `missing "${want}" in:\n${e}`);
  p.readiness = {energy: 'scale'};
  assert.match(validatePlanV2('base', p).join(), /readiness must be a list of fields/);
});

test('a choice extra field needs options', () => {
  const p = plan(); p.days['w1-mon'].items[0].extra = [{id: 'speed', label: 'Bar speed', type: 'choice'}];
  assert.match(validatePlanV2('base', p).join(), /options for a choice/);
});

test('version 1 programs are still validated as before', () => {
  assert.match(validateProgram('x', {name: 'X', start: '2026-12-21', weeks: 1, days: {'w1-mon': {type: 'train', items: [{id: 'a', name: 'A', sets: [{load: {pct: 0.5, of: 'curl'}, reps: 5}]}]}}}).join(), /percent load needs pct/);
});

test('a plan with a list directly inside a list is rejected, naming where', () => {
  const p = plan(); p.rpeTable = [[8, 0.922], [9, 0.955]];
  const errors = validatePlanV2('base', p).join(' | ');
  assert.match(errors, /rpeTable\[0\]: a list directly inside a list can't be stored/);
  assert.match(errors, /rpeTable must be a list of \{rpe, pct\}/);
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

test('views.records lists tracks of this plan, each once', () => {
  const p = plan();
  p.views = {records: ['Squat']};
  assert.deepEqual(validatePlanV2('base', p), []);
  p.views = {records: ['Squat', 'Squat', 'Bench']};
  const e = validatePlanV2('base', p).join('\n');
  assert.match(e, /views.records: Squat is listed twice/);
  assert.match(e, /views.records: no exercise in this plan has track "Bench" \(tracks: Squat\)/);
  for (const bad of ['Squat', [''], [3], Array(21).fill('Squat')]) {
    p.views = {records: bad};
    assert.match(validatePlanV2('base', p).join(), /views.records must be a list of up to 20 track names/, JSON.stringify(bad));
  }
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

test('the example plan is valid and uses no removed field', () => {
  assert.deepEqual(validateProgram('next-block', PLAN_TEMPLATE), []);
  assert.deepEqual(strictPlanErrors(PLAN_TEMPLATE), []);
});

test('parsePlanJSON reads one plan object and says why it cannot', () => {
  assert.deepEqual(parsePlanJSON(JSON.stringify(PLAN_TEMPLATE)), {program: PLAN_TEMPLATE, errors: []});
  assert.match(parsePlanJSON('week,day').errors[0], /^The file is not valid JSON: /);
  assert.deepEqual(parsePlanJSON('[1, 2]').errors, ['The file must hold one plan object, like the template.']);
  assert.deepEqual(parsePlanJSON('').program, undefined);
});

test('a full profile is valid, null clears any field, and an empty fragment is fine', () => {
  assert.deepEqual(profileErrors({weightClass: '83 kg', heightCm: 178, birthDate: '1995-06-30', trainingYears: 6,
    maxes: {squat: 182.5, bench: 120, deadlift: null}, goals: 'Total 500', notes: 'Left trap'}), []);
  assert.deepEqual(profileErrors({heightCm: null, maxes: null, goals: null}), []);
  assert.deepEqual(profileErrors({}), []);
});

test('profile values of the wrong kind are rejected, naming the field', () => {
  assert.deepEqual(profileErrors([]), ['the profile must be an object']);
  assert.deepEqual(profileErrors({trainingYears: '6', weightClass: 'x'.repeat(41), maxes: 180}), [
    'trainingYears must be a number from 0 to 80', 'weightClass must be text of at most 40 characters', 'maxes must be an object like {squat: 180}']);
});

// The committed templates, read from the repo's templates/ folder.
const TEMPLATE_DIR = new URL('../../templates/', import.meta.url);
const templates = readdirSync(TEMPLATE_DIR).filter(f => f.endsWith('.json')).map(f => ({file: f, t: JSON.parse(readFileSync(new URL(f, TEMPLATE_DIR), 'utf8'))}));

test('every committed template is valid, named after its file, and needs a max for each placeholder lift', () => {
  assert.ok(templates.length >= 3, 'at least three templates');
  for (const {file, t} of templates) {
    assert.deepEqual(templateErrors(t), [], file);
    assert.equal(file, t.id + '.json');
  }
});

test('a template filled with final loads and a start Monday saves as a plan', () => {
  for (const {t} of templates) {
    const plan = JSON.parse(JSON.stringify(t.plan), (k, v) => (v && typeof v === 'object' && 'pct' in v ? 100 : v));
    plan.start = '2027-01-04';
    assert.deepEqual(strictPlanErrors(plan).concat(validateProgram(t.id, plan)), [], t.id);
  }
});

test('a template as it stands cannot be saved: its placeholders are refused', () => {
  const {t} = templates[0];
  assert.match(strictPlanErrors({...t.plan, start: '2027-01-04'}).join(), /percentages are not worked out/);
});

test('template problems are named', () => {
  const t = JSON.parse(JSON.stringify(templates[0].t));
  t.id = 'Bad Id'; t.title = ''; t.needs = ['curl']; t.rounding = 0; t.weeks = 99; t.plan.start = '2027-01-04';
  const day = Object.values(t.plan.days).find(d => d.type === 'train');
  day.items[0].sets[0].load = {pct: 2, of: 'press'};
  const e = templateErrors(t).join('\n');
  for (const want of ['id must be', 'title is required', 'needs must list lifts', 'rounding must be', 'weeks must equal plan.weeks',
    'plan.start must be left out', 'load is a share of "press"', 'pct must be a number above 0 and at most 1.1'])
    assert.ok(e.includes(want), `missing "${want}" in:\n${e}`);
  assert.deepEqual(templateErrors('x'), ['the template must be an object']);
  assert.match(templateErrors({...templates[0].t, plan: undefined}).join(), /plan is required/);
});

test('bar and plates: a bar of 5 to 50 kg, and up to 15 plate weights in pairs, each once', () => {
  assert.deepEqual(profileErrors({bar: 20, plates: [{weight: 25, pairs: 4}, {weight: 1.25, pairs: 1}, {weight: 0.5, pairs: 0}]}), []);
  assert.deepEqual(profileErrors({bar: null, plates: null}), []);
  const e = profileErrors({bar: 60, plates: [{weight: 25, pairs: 2}, {weight: 25, pairs: 1.5}, {weight: 0.1, pairs: 1}, 'x', {weight: 5, pairs: 1, colour: 'red'}]}).join('\n');
  for (const want of ['bar must be a number of kg from 5 to 50', 'plates 2: 25 kg is listed twice', 'plates 2: pairs must be a whole number',
    'plates 3: weight must be a number of kg from 0.25 to 50', 'plates 4: must be {weight, pairs}', 'plates 5: colour is not a plate field'])
    assert.ok(e.includes(want), `missing "${want}" in:\n${e}`);
  assert.match(profileErrors({plates: {25: 4}}).join(), /plates must be a list of up to 15/);
  assert.match(profileErrors({plates: Array.from({length: 16}, (_, i) => ({weight: i + 1, pairs: 1}))}).join(), /up to 15/);
});
