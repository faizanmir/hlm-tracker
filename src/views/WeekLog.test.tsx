// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {planBlock} from '../model/block';
import {logsOf} from '../model/logs';
import type {Session, WeekLog as WeekDoc} from '../model/logs';
import {testPlan} from '../model/test-plan';
import {WeekLog} from './WeekLog';
import {recordsFor} from '../model/records';
import type {WeekLogProps} from './WeekLog';

afterEach(cleanup);
const block = planBlock('t', testPlan());

function setup(over: Partial<WeekLogProps> = {}, sessions: Record<string, Session> = {}, weeks: Record<string, WeekDoc> = {}) {
  const actions = {setCheckin: vi.fn(), commit: vi.fn()};
  const props: WeekLogProps = {block, logs: logsOf(block, sessions, weeks), week: 1, checkin: weeks['t~w1'], actions, ...over};
  return {...render(<WeekLog {...props} />), actions};
}

const charted = planBlock('t', {...testPlan(), views: {charts: [
  {title: 'Sets done', metrics: ['sets']}, {title: 'Top sets', metrics: ['top:Bench', 'top:Row']}, {title: 'Bodyweight', metrics: ['checkin:bw']}]}});

test('the heading gives the week, its dates and its label', () => {
  setup();
  expect(screen.getByRole('heading', {name: 'Week 1 log'})).toBeTruthy();
  expect(screen.getByText('Mon 4 Jan – Sun 10 Jan')).toBeTruthy();
  expect(screen.getByText('Base')).toBeTruthy();
});

test('nothing is worked out: no praise card', () => {
  const {container} = setup({}, {'t~w1-mon': {sets: {bench: {'0': {w: '75', r: '5', done: true}}}}});
  expect(container.querySelector('.praise')).toBeNull();
});

test('one chart per chart the plan lists, titled', () => {
  const {container} = setup({block: charted, logs: logsOf(charted, {}, {})});
  expect([...container.querySelectorAll('.chart > .eyebrow')].map(e => e.textContent)).toEqual(['Sets done', 'Top sets', 'Bodyweight']);
});

test('line charts with nothing logged say so', () => {
  setup({block: charted, logs: logsOf(charted, {}, {})});
  expect(screen.getAllByText('Nothing logged yet.').length).toBe(2);
});

test('the lift table shows the best set for each main lift trained that week', () => {
  const {container} = setup({}, {'t~w1-mon': {sets: {bench: {'1': {w: '85', r: '3', rpe: '8', done: true}}}}});
  const rows = [...container.querySelectorAll('.tbl tbody tr')].map(tr => [...tr.children].map(td => td.textContent));
  expect(rows).toEqual([['Bench (Mon)', '85 × 3 @ 8'], ['Row (Mon)', '–']]);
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
  const b = planBlock('t', p);
  const {container} = render(<WeekLog block={b} logs={logsOf(b, {}, {})} week={1} checkin={undefined} actions={{setCheckin: vi.fn(), commit: vi.fn()}} />);
  expect([...container.querySelectorAll('.chart > .eyebrow')].map(e => e.textContent)).toEqual(['Bench progress']);
});

test('a plan whose views list no charts has no progress card', () => {
  const p = testPlan(); p.views = {compare: []};
  const b = planBlock('t', p);
  render(<WeekLog block={b} logs={logsOf(b, {}, {})} week={1} checkin={undefined} actions={{setCheckin: vi.fn(), commit: vi.fn()}} />);
  expect(screen.queryByRole('heading', {name: 'Block progress'})).toBeNull();
});

test("the week's new bests are listed for the plan's record tracks, in day order", () => {
  const twoWeeks = planBlock('t', {...testPlan(), days: {...testPlan().days, 'w2-mon': testPlan().days['w1-mon']}});
  const sessions = {'t~w1-mon': {sets: {bench: {'0': {w: '75', r: '5', done: true}}, row: {'0': {w: '60', r: '8', done: true}}}},
    't~w2-mon': {sets: {bench: {'0': {w: '77.5', r: '5', done: true}, '1': {w: '70', r: '5', done: true}}}}};
  const logs = logsOf(twoWeeks, sessions, {});
  const records = recordsFor([{block: twoWeeks, logs}], ['Bench']);
  const {container} = render(<WeekLog block={twoWeeks} logs={logs} week={2} checkin={undefined} records={records} actions={{setCheckin: vi.fn(), commit: vi.fn()}} />);
  expect([...container.querySelectorAll('#week-bests li')].map(li => li.textContent)).toEqual(['Bench 77.5 kg × 5 Mon']);
});

test('a week with no new bests says so; a plan without record tracks shows no section', () => {
  const records = recordsFor([{block, logs: logsOf(block, {}, {})}], ['Bench']);
  const {container, unmount} = setup({records});
  expect(container.querySelector('#week-bests')?.textContent).toContain('None yet.');
  unmount();
  setup({records: recordsFor([], [])});
  expect(document.querySelector('#week-bests')).toBeNull();
});
