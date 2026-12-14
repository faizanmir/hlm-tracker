import {expect, test} from 'vitest';
import {CSV_TEMPLATE} from '../../program.js';
import type {BlockSpan} from '../../program.js';
import {checkUpload, newUpload, uploadSummary} from './upload';

const span = (start: string, weeks: number, id = 'old', name = 'Old block'): BlockSpan => ({id, name, start: new Date(start + 'T00:00'), weeks});

test('a new upload is named after the file, without extension or separators', () => {
  expect(newUpload('my_next-block.CSV', 'x', [], new Date(2027, 0, 6)).name).toBe('my next block');
});

test('a new upload starts on the first Monday after today when nothing is planned', () => {
  expect(newUpload('a.csv', '', [], new Date(2027, 0, 6)).start).toBe('2027-01-11');
});

test('a new upload starts on the first Monday after the last block ends', () => {
  expect(newUpload('a.csv', '', [span('2027-01-04', 4)], new Date(2027, 0, 6)).start).toBe('2027-02-01');
});

test('the template makes a valid program with its id', () => {
  const r = checkUpload({fileName: 't.csv', text: CSV_TEMPLATE, name: 'My block', start: '2027-03-01'}, [], []);
  expect(r.ok).toBe(true);
  expect('id' in r && r.id).toBe('my-block-20270301');
  expect('replaces' in r && r.replaces).toBe(false);
});

test('an upload whose id already exists replaces it', () => {
  const r = checkUpload({fileName: 't.csv', text: CSV_TEMPLATE, name: 'My block', start: '2027-03-01'}, [], ['my-block-20270301']);
  expect(r.ok && r.replaces).toBe(true);
});

test('an upload overlapping another block can not be saved, and says which block', () => {
  const r = checkUpload({fileName: 't.csv', text: CSV_TEMPLATE, name: 'My block', start: '2027-03-01'}, [span('2027-02-22', 2)], []);
  expect(r.ok).toBe(false);
  expect(r.errors.join()).toMatch(/overlap "Old block"/);
});

test('replacing a block does not count as overlapping itself', () => {
  const r = checkUpload({fileName: 't.csv', text: CSV_TEMPLATE, name: 'My block', start: '2027-03-01'},
    [span('2027-03-01', 1, 'my-block-20270301', 'My block')], ['my-block-20270301']);
  expect(r.ok).toBe(true);
});

test('a CSV that does not parse gives errors and no program', () => {
  const r = checkUpload({fileName: 't.csv', text: 'nonsense', name: 'X', start: '2027-03-01'}, [], []);
  expect(r.ok).toBe(false);
  expect(r.errors.length).toBeGreaterThan(0);
  expect('program' in r).toBe(false);
});

test('the summary counts training days, exercises and sets, and gives the last day', () => {
  const r = checkUpload({fileName: 't.csv', text: CSV_TEMPLATE, name: 'My block', start: '2027-03-01'}, [], []);
  if (!r.ok) throw new Error(r.errors.join());
  const s = uploadSummary(r.program);
  expect(s.weeks).toBe(1);
  expect(s.end).toEqual(new Date(2027, 2, 7));
  expect(s.trainingDays).toBeGreaterThan(0);
  expect(s.exercises).toBeGreaterThanOrEqual(s.trainingDays);
  expect(s.sets).toBeGreaterThanOrEqual(s.exercises);
});

test('the template makes a version 2 plan with final loads, the classic check-in and views for its tracks', () => {
  const r = checkUpload({fileName: 't.csv', text: CSV_TEMPLATE, name: 'My block', start: '2027-03-01'}, [], []);
  if (!r.ok) throw new Error(r.errors.join());
  expect(r.program.version).toBe(2);
  expect(r.program.days['w1-mon'].items![0]).toMatchObject({track: 'Bench', sets: [{load: 90, reps: 5}]});
  expect(r.program.checkin!.map(c => c.id)).toEqual(['bw', 'sleep', 'appetite', 'motivation', 'note']);
  expect(r.program.views!.compare!.map(c => c.metric)).toContain('top:Deadlift');
});

test('a percentage load is refused, naming the line', () => {
  const r = checkUpload({fileName: 't.csv', text: 'week,day,exercise,sets,reps,load\n1,Mon,Bench,3,5,75%bench\n', name: 'X', start: '2027-03-01'}, [], []);
  expect(r.errors).toEqual(['Line 2: load "75%bench" must be the final weight, e.g. 102.5; percentages are not worked out']);
});

test('a CSV with the old lift or phase columns says what replaces them', () => {
  const r = checkUpload({fileName: 't.csv', text: 'week,day,exercise,lift,phase,sets,reps,load\n1,Mon,Bench,bench,vol,3,5,90\n', name: 'X', start: '2027-03-01'}, [], []);
  expect(r.errors).toEqual(['Column lift is no longer used: use track, any series name such as Bench.', 'Column phase is no longer used: put the phase name in week_label.']);
});
