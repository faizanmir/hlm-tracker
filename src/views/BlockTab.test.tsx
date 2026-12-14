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

const block = planBlock('t', testPlan());
function setup(over: Partial<BlockTabProps> = {}, sessions: Record<string, Session> = {}) {
  const actions = {goToWeek: vi.fn()};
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
  expect(within(rows[0] as HTMLElement).getByText('Base')).toBeTruthy();
});

test('a week button opens that week', async () => {
  const {actions} = setup();
  await userEvent.click(screen.getByRole('button', {name: 'W2'}));
  expect(actions.goToWeek).toHaveBeenCalledWith(2);
});

test('series cells show the heaviest ticked set, or a dash', () => {
  const {container} = setup({}, {'t~w1-mon': {sets: {bench: {'1': {w: '85', r: '3', rpe: '8', done: true}}}}});
  const benchCol = [...container.querySelectorAll('.tbl thead th')].findIndex(th => th.textContent === 'Bench');
  const rows = container.querySelectorAll('.tbl tbody tr');
  expect(rows[0].children[benchCol].textContent).toBe('85 × 3 @ 8');
  expect(rows[1].children[benchCol].textContent).toBe('–');
});

test('nothing is worked out: no reference values and no max estimate', () => {
  setup({}, {'t~w2-mon': {sets: {'bench-single': {'0': {w: '95', r: '1', rpe: '9', done: true}}}}});
  expect(screen.queryByRole('heading', {name: 'Reference values'})).toBeNull();
  expect(screen.queryByText(/max estimate/i)).toBeNull();
});

test('programs that fail validation are listed', () => {
  setup({bad: [{id: 'x', name: 'Broken', errors: ['weeks is missing']}]});
  expect(screen.getByText(/Program "Broken" can't be used/)).toBeTruthy();
  expect(screen.getByText('weeks is missing')).toBeTruthy();
});
