// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {planBlock} from '../model/block';
import {logsOf} from '../model/logs';
import type {Session, WeekLog as WeekDoc} from '../model/logs';
import {testPlan} from '../model/test-plan';
import {WeekLog} from './WeekLog';
import type {WeekLogProps} from './WeekLog';

afterEach(cleanup);
const block = planBlock('t', testPlan(), 'plan');

function setup(over: Partial<WeekLogProps> = {}, sessions: Record<string, Session> = {}, weeks: Record<string, WeekDoc> = {}) {
  const actions = {setCheckin: vi.fn(), commit: vi.fn()};
  const props: WeekLogProps = {block, logs: logsOf(block, sessions, weeks), week: 1, todayWeek: 1, checkin: weeks['t~w1'], actions, ...over};
  return {...render(<WeekLog {...props} />), actions};
}

test('the heading gives the week, its dates and its phase', () => {
  setup();
  expect(screen.getByRole('heading', {name: 'Week 1 log'})).toBeTruthy();
  expect(screen.getByText('Mon 4 Jan – Sun 10 Jan')).toBeTruthy();
  expect(screen.getByText('Phase 1 Base')).toBeTruthy();
});

test('the praise card reflects what was logged', () => {
  setup({}, {'t~w1-mon': {sets: {bench: {'0': {w: '75', r: '5', done: true}}}}});
  expect(screen.getByText('1 sets done this week. Every one counts toward week 2.')).toBeTruthy();
  expect(screen.getByText('You moved 375 kg in total.')).toBeTruthy();
});

test('one chart per metric the block has, titled', () => {
  const {container} = setup();
  expect([...container.querySelectorAll('.chart > .eyebrow')].map(e => e.textContent)).toEqual([
    'Sets done', 'Volume (kg × reps)', 'Distance (km)', 'Time (min)', 'Top set per main lift (kg)', 'Bodyweight (kg)', 'Recovery markers (1–5)']);
});

test('line charts with nothing logged say so', () => {
  setup();
  expect(screen.getAllByText('Nothing logged yet.').length).toBe(3);
});

test('the lift table shows target and best set for each main lift', () => {
  const {container} = setup({}, {'t~w1-mon': {sets: {bench: {'1': {w: '85', r: '3', rpe: '8', done: true}}}}});
  const rows = [...container.querySelectorAll('.tbl tbody tr')].map(tr => [...tr.children].map(td => td.textContent));
  expect(rows).toEqual([['Bench (Mon)', '82.5', '85 × 3 @ 8'], ['Row (Mon)', 'Singles', '–']]);
});

test('scale check-ins are buttons; the chosen one is pressed, and tapping it again clears it', async () => {
  const {actions} = setup({}, {}, {'t~w1': {sleep: 4}});
  const four = screen.getByRole('button', {name: '4'});
  expect(four.getAttribute('aria-pressed')).toBe('true');
  await userEvent.click(four);
  expect(actions.setCheckin).toHaveBeenLastCalledWith(1, 'sleep', null);
  await userEvent.click(screen.getByRole('button', {name: '2'}));
  expect(actions.setCheckin).toHaveBeenLastCalledWith(1, 'sleep', 2);
});

test('number and text check-ins send every keystroke and redraw when left', async () => {
  const {actions} = setup({}, {}, {'t~w1': {bw: '80'}});
  const bw = screen.getByLabelText('Bodyweight (kg)') as HTMLInputElement;
  expect(bw.value).toBe('80');
  await userEvent.type(bw, '.5');
  expect(actions.setCheckin).toHaveBeenLastCalledWith(1, 'bw', '80.5');
  await userEvent.type(screen.getByLabelText('Note'), 'ok');
  expect(actions.commit).toHaveBeenCalledTimes(1);
  expect(actions.setCheckin).toHaveBeenLastCalledWith(1, 'note', 'ok');
});

test('a week with no check-in document shows empty fields', () => {
  setup();
  expect((screen.getByLabelText('Bodyweight (kg)') as HTMLInputElement).value).toBe('');
  // By id: the label around the rating group also names its first button (existing markup, kept for now).
  expect(document.getElementById('rt-sleep-1')?.getAttribute('aria-pressed')).toBe('false');
});

test('a plan with views draws only the charts it lists, titled as it says', () => {
  const p = testPlan(); p.views = {charts: [{title: 'Bench progress', metrics: ['top:Bench']}]};
  const b = planBlock('t', p, 'plan');
  const {container} = render(<WeekLog block={b} logs={logsOf(b, {}, {})} week={1} todayWeek={1} checkin={undefined} actions={{setCheckin: vi.fn(), commit: vi.fn()}} />);
  expect([...container.querySelectorAll('.chart > .eyebrow')].map(e => e.textContent)).toEqual(['Bench progress']);
});

test('a plan whose views list no charts has no progress card', () => {
  const p = testPlan(); p.views = {compare: []};
  const b = planBlock('t', p, 'plan');
  render(<WeekLog block={b} logs={logsOf(b, {}, {})} week={1} todayWeek={1} checkin={undefined} actions={{setCheckin: vi.fn(), commit: vi.fn()}} />);
  expect(screen.queryByRole('heading', {name: 'Block progress'})).toBeNull();
});
