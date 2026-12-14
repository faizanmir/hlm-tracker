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
