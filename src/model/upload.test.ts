import {expect, test} from 'vitest';
import {PLAN_TEMPLATE} from '../../program.js';
import type {BlockSpan} from '../../program.js';
import {checkUpload, newUpload, uploadSummary} from './upload';

const span = (start: string, weeks: number, id = 'old', name = 'Old block'): BlockSpan => ({id, name, start: new Date(start + 'T00:00'), weeks});
const TEMPLATE = JSON.stringify(PLAN_TEMPLATE);
const draft = (over: {text?: string; name?: string; start?: string} = {}) => ({fileName: 't.json', text: TEMPLATE, name: 'My block', start: '2027-03-01', ...over});
const today = new Date(2027, 0, 6);

test('a new upload takes its name and start from the plan in the file', () => {
  expect(newUpload('t.json', TEMPLATE, [], today)).toMatchObject({name: 'Next block', start: '2027-01-04'});
});

test('without a name in the file, the upload is named after the file, without extension or separators', () => {
  expect(newUpload('my_next-block.JSON', '{}', [], today).name).toBe('my next block');
});

test('without a start in the file, the upload starts on the first Monday after today when nothing is planned', () => {
  expect(newUpload('a.json', '{}', [], today).start).toBe('2027-01-11');
});

test('without a start in the file, the upload starts on the first Monday after the last block ends', () => {
  expect(newUpload('a.json', 'not json', [span('2027-01-04', 4)], today).start).toBe('2027-02-01');
});

test('the template makes a valid program; its id comes from the name and start as edited', () => {
  const r = checkUpload(draft(), [], []);
  expect(r.ok).toBe(true);
  expect('id' in r && r.id).toBe('my-block-20270301');
  expect('program' in r && [r.program.name, r.program.start]).toEqual(['My block', '2027-03-01']);
  expect('replaces' in r && r.replaces).toBe(false);
});

test('an upload whose id already exists replaces it', () => {
  const r = checkUpload(draft(), [], ['my-block-20270301']);
  expect(r.ok && r.replaces).toBe(true);
});

test('an upload overlapping another block can not be saved, and says which block', () => {
  const r = checkUpload(draft(), [span('2027-02-22', 2)], []);
  expect(r.ok).toBe(false);
  expect(r.errors.join()).toMatch(/overlap "Old block"/);
});

test('replacing a block does not count as overlapping itself', () => {
  const r = checkUpload(draft(), [span('2027-03-01', 1, 'my-block-20270301', 'My block')], ['my-block-20270301']);
  expect(r.ok).toBe(true);
});

test('a file that is not JSON gives an error and no program', () => {
  const r = checkUpload(draft({text: 'week,day,exercise'}), [], []);
  expect(r.ok).toBe(false);
  expect(r.errors[0]).toMatch(/^The file is not valid JSON/);
  expect('program' in r).toBe(false);
});

test('an invalid plan lists what is wrong', () => {
  const r = checkUpload(draft({text: JSON.stringify({...PLAN_TEMPLATE, weeks: 0})}), [], []);
  expect(r.ok).toBe(false);
  expect(r.errors).toContain('weeks must be a whole number from 1 to 52');
});

test('a plan with percent loads or other removed fields is refused, naming them', () => {
  const p = structuredClone(PLAN_TEMPLATE) as unknown as Record<string, unknown>;
  p.refs = {bench: {name: 'Bench', value: 100}};
  const r = checkUpload(draft({text: JSON.stringify(p)}), [], []);
  expect(r.errors).toContain('refs is no longer part of the format: give every load as a final number');
});

test('the summary counts training days, exercises and sets, and gives the last day', () => {
  const r = checkUpload(draft(), [], []);
  if (!r.ok) throw new Error(r.errors.join());
  expect(uploadSummary(r.program)).toMatchObject({weeks: 1, end: new Date(2027, 2, 7), trainingDays: 3, exercises: 4, sets: 9});
});

test('an uploaded file never carries a lastChange over', () => {
  const r = checkUpload({...draft(), text: JSON.stringify({...PLAN_TEMPLATE, lastChange: {at: '2026-12-14T08:00:00Z', reason: 'old'}})}, [], []);
  expect(r.ok).toBe(true);
  expect('program' in r && 'lastChange' in r.program).toBe(false);
});
