// @vitest-environment jsdom
import {cleanup, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {planBlock} from '../model/block';
import {logsOf} from '../model/logs';
import type {Session} from '../model/logs';
import {testPlan} from '../model/test-plan';
import {BlockTab} from './BlockTab';
import type {BlockTabProps} from './BlockTab';

afterEach(cleanup);

const block = planBlock('t', testPlan(), 'plan');
function setup(over: Partial<BlockTabProps> = {}, sessions: Record<string, Session> = {}) {
  const actions = {goToWeek: vi.fn(), setRef: vi.fn(), commitRefs: vi.fn()};
  const props: BlockTabProps = {
    block, logs: logsOf(block, sessions, {}), currentWeek: 1, bad: [], email: 'lifter@example.com',
    upload: {draft: null, check: null, message: null}, actions,
    uploadActions: {chooseFile: vi.fn(), setField: vi.fn(), save: vi.fn(), cancel: vi.fn(), downloadTemplate: vi.fn()},
    dataActions: {exportJSON: vi.fn(), importJSON: vi.fn(), signOut: vi.fn()},
    ...over,
  };
  return {...render(<BlockTab {...props} />), actions};
}

test('the heading names the block, its start and its length', () => {
  setup();
  expect(screen.getByText('Test block · starts Mon 4 Jan 2027')).toBeTruthy();
  expect(screen.getByRole('heading', {name: '2-week overview'})).toBeTruthy();
});

test('one overview row per week, the current week marked', () => {
  const {container} = setup({currentWeek: 2});
  const rows = container.querySelectorAll('.tbl tbody tr');
  expect(rows.length).toBe(2);
  expect([...rows].map(r => r.className)).toEqual(['', 'cur']);
  expect(within(rows[0] as HTMLElement).getByText('1 Base')).toBeTruthy();
});

test('a week button opens that week', async () => {
  const {actions} = setup();
  await userEvent.click(screen.getByRole('button', {name: 'W2'}));
  expect(actions.goToWeek).toHaveBeenCalledWith(2);
});

test('series cells show the top-set target, with the heaviest ticked set underneath', () => {
  const {container} = setup({}, {'t~w1-mon': {sets: {bench: {'1': {w: '85', r: '3', rpe: '8', done: true}}}}});
  const benchCol = [...container.querySelectorAll('.tbl thead th')].findIndex(th => th.textContent === 'Bench');
  const cell = container.querySelectorAll('.tbl tbody tr')[0].children[benchCol];
  expect(cell.textContent).toBe('82.585 × 3 @ 8');
  expect(cell.querySelector('.muted')?.textContent).toBe('85 × 3 @ 8');
});

test('each reference value has an input; an empty value shows an empty box', () => {
  setup();
  expect((screen.getByLabelText('Bench 1RM (kg)') as HTMLInputElement).value).toBe('100');
  expect((screen.getByLabelText('Row max (kg)') as HTMLInputElement).value).toBe('');
});

test('typing a reference value sends each keystroke and keeps the text, leaving the input redraws', async () => {
  const {actions} = setup();
  const input = screen.getByLabelText('Bench 1RM (kg)') as HTMLInputElement;
  await userEvent.clear(input);
  await userEvent.type(input, '11');
  expect(input.value).toBe('11');
  expect(actions.setRef).toHaveBeenLastCalledWith('bench', 11);
  expect(actions.setRef).toHaveBeenCalledWith('bench', NaN);
  expect(actions.commitRefs).not.toHaveBeenCalled();
  await userEvent.tab();
  expect(actions.commitRefs).toHaveBeenCalledTimes(1);
});

test('after leaving the input it shows the stored value again', async () => {
  const {rerender, actions} = setup();
  const input = screen.getByLabelText('Bench 1RM (kg)') as HTMLInputElement;
  await userEvent.type(input, 'x');
  await userEvent.tab();
  expect(actions.commitRefs).toHaveBeenCalled();
  rerender(<BlockTab block={block} logs={logsOf(block, {}, {})} currentWeek={1} bad={[]} email="e" upload={{draft: null, check: null, message: null}}
    actions={actions} uploadActions={{chooseFile: vi.fn(), setField: vi.fn(), save: vi.fn(), cancel: vi.fn(), downloadTemplate: vi.fn()}}
    dataActions={{exportJSON: vi.fn(), importJSON: vi.fn(), signOut: vi.fn()}} />);
  expect(input.value).toBe('100');
});

test('the max estimate card shows the estimate weeks, the lift and the RPE chart', () => {
  setup({}, {'t~w2-mon': {sets: {'bench-single': {'0': {w: '95', r: '1', rpe: '9', done: true}}}}});
  const card = screen.getByRole('heading', {name: 'Week 2 max estimate'}).closest('.card') as HTMLElement;
  expect([...card.querySelectorAll('tbody td')].map(td => td.textContent)).toEqual(['Bench', '95 × 1 @ 9', '100', '+0']);
  expect(card.textContent).toContain('RPE chart: 8 = 92.2%, 9 = 95.5%.');
});

test('programs that fail validation are listed', () => {
  setup({bad: [{id: 'x', name: 'Broken', errors: ['weeks is missing']}]});
  expect(screen.getByText(/Program "Broken" can't be used/)).toBeTruthy();
  expect(screen.getByText('weeks is missing')).toBeTruthy();
});
