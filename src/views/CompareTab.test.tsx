// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {planBlock} from '../model/block';
import type {WeekStats} from '../model/stats';
import {testPlan} from '../model/test-plan';
import {CompareTab} from './CompareTab';

afterEach(cleanup);

const block = planBlock('t', {...testPlan(), views: {compare: [{label: 'Volume', metric: 'volume'}, {label: 'Bench top set', metric: 'top:Bench'}]}});
const week = (over: Partial<WeekStats> = {}): WeekStats => ({total: 10, done: 0, pct: 0, vol: 0, dist: 0, mins: 0, top: {}, ck: {}, ...over});

function setup(currentWeek = 1) {
  const goToWeek = vi.fn();
  const r = render(<CompareTab block={block} stats={[week({top: {Bench: 80}}), week({top: {Bench: 85}})]} currentWeek={currentWeek} goToWeek={goToWeek} />);
  return {...r, goToWeek};
}

test('one column per week, labelled with the week and its label', () => {
  const {container} = setup();
  expect([...container.querySelectorAll('thead th')].map(th => th.textContent)).toEqual(['Metric', 'W1Base', 'W2Week 2']);
});

test('the current week column is highlighted in the header and every row', () => {
  const {container} = setup(2);
  const rows = container.querySelectorAll('tbody tr').length;
  expect(container.querySelectorAll('.curw').length).toBe(rows + 1);
  expect(container.querySelector('thead .curw')?.textContent).toBe('W2Week 2');
});

test('tapping a week opens it', async () => {
  const {goToWeek} = setup();
  await userEvent.click(screen.getByRole('button', {name: /^W2/}));
  expect(goToWeek).toHaveBeenCalledWith(2);
});

test('cells show the value, a dash when empty, and the change underneath', () => {
  const {container} = setup();
  const bench = [...container.querySelectorAll('tbody tr')].find(tr => tr.firstChild?.textContent === 'Bench top set')!;
  expect([...bench.querySelectorAll('td')].slice(1).map(td => td.textContent)).toEqual(['80 kg', '85 kg▲ +5 kg']);
  expect(bench.querySelector('small.up')?.textContent).toBe('▲ +5 kg');
  const vol = [...container.querySelectorAll('tbody tr')].find(tr => tr.firstChild?.textContent === 'Volume')!;
  expect([...vol.querySelectorAll('td')].slice(1).map(td => td.textContent)).toEqual(['–', '–']);
});

test('a plan with views shows the rows it lists, labelled as it says', () => {
  const p = testPlan(); p.views = {compare: [{label: 'Bench best', metric: 'top:Bench'}]};
  const b = planBlock('t', p);
  const {container} = render(<CompareTab block={b} stats={[week({top: {Bench: 80}}), week()]} currentWeek={1} goToWeek={vi.fn()} />);
  expect([...container.querySelectorAll('tbody td:first-child')].map(td => td.textContent)).toEqual(['Bench best']);
});

test('a plan without comparisons says so', () => {
  render(<CompareTab block={planBlock('t', testPlan())} stats={[week(), week()]} currentWeek={1} goToWeek={vi.fn()} />);
  expect(screen.getByText('This plan defines no comparisons.')).toBeTruthy();
});
