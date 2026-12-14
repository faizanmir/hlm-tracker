// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import {afterEach, expect, test} from 'vitest';
import type {LiftRecord, Records} from '../model/records';
import {RecordsTab} from './RecordsTab';

afterEach(cleanup);

const rec = (reps: number, load: number, units = 'kg'): LiftRecord => ({track: 'Bench', reps, load, units, date: new Date(2027, 0, 4),
  blockId: 'jan', blockName: 'January', week: 1, day: 0, exId: 'bench', si: 0});

test('each listed track gets a table: reps, best load and when, fewest reps first', () => {
  const records: Records = {tracks: [{track: 'Bench', best: [rec(3, 105), rec(5, 102.5), rec(5, 235, 'lb')]}, {track: 'Squat', best: []}], newBest: new Map()};
  const {container} = render(<RecordsTab blockName="March" records={records} />);
  expect(screen.getByRole('heading', {name: 'Records'})).toBeTruthy();
  const rows = [...container.querySelectorAll('.rec tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
  expect(rows).toEqual([['× 3', '105 kg', 'Mon 4 Jan 2027 · January W1'], ['× 5', '102.5 kg', 'Mon 4 Jan 2027 · January W1'],
    ['× 5', '235 lb', 'Mon 4 Jan 2027 · January W1']]);
  expect(container.querySelector('#rec-bench-5')).toBeTruthy();
  expect(container.querySelector('#rec-bench-5-lb')).toBeTruthy();
  expect(screen.getByText('Nothing ticked yet.')).toBeTruthy();
});

test('a plan that lists no records says how to add them', () => {
  const {container} = render(<RecordsTab blockName="March" records={{tracks: [], newBest: new Map()}} />);
  expect(container.querySelector('#no-records')?.textContent).toMatch(/views\.records/);
});
