// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {EmptyState} from './EmptyState';
import type {EmptyStateProps} from './EmptyState';

afterEach(cleanup);

function setup(over: Partial<EmptyStateProps> = {}) {
  const dataActions = {exportJSON: vi.fn(), importJSON: vi.fn(), signOut: vi.fn()};
  const props: EmptyStateProps = {loaded: true, bad: [], email: 'lifter@example.com', upload: {draft: null, check: null, message: null},
    uploadActions: {chooseFile: vi.fn(), setField: vi.fn(), save: vi.fn(), cancel: vi.fn(), downloadTemplate: vi.fn()}, dataActions, ...over};
  return {...render(<EmptyState {...props} />), dataActions};
}

test('while plans are loading it says so and offers nothing else', () => {
  setup({loaded: false});
  expect(screen.getByText('Loading your plans…')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

test('once loaded with no plan it offers the upload and the data tools', () => {
  setup();
  expect(screen.getByRole('heading', {name: 'No plan yet'})).toBeTruthy();
  expect(screen.getByRole('heading', {name: 'Load next program'})).toBeTruthy();
  expect(screen.getByText(/Signed in as lifter@example.com\./)).toBeTruthy();
});

test('it lists programs that could not be used', () => {
  setup({bad: [{id: 'p', name: '', errors: ['a', 'b']}]});
  expect(screen.getByText(/Program "p" can't be used/)).toBeTruthy();
});

test('the data tools: export, import a file, sign out', async () => {
  const {dataActions, container} = setup();
  await userEvent.click(screen.getByRole('button', {name: 'Export JSON'}));
  await userEvent.click(screen.getByRole('button', {name: 'Sign out'}));
  const file = new File(['{}'], 'backup.json', {type: 'application/json'});
  const input = container.querySelector('#import-file') as HTMLInputElement;
  await userEvent.upload(input, file);
  expect(dataActions.exportJSON).toHaveBeenCalled();
  expect(dataActions.signOut).toHaveBeenCalled();
  expect(dataActions.importJSON).toHaveBeenCalledWith(file);
  expect(input.value).toBe('');
});

test('a failing program shows its first 8 problems only', () => {
  setup({bad: [{id: 'p', name: 'P', errors: Array.from({length: 10}, (_, i) => `e${i + 1}`)}]});
  expect(screen.getByText('e8')).toBeTruthy();
  expect(screen.queryByText('e9')).toBeNull();
});

test('with templates, the empty state offers them before the upload', () => {
  const {container} = setup({templates: {templates: [{id: 'beginner-3day', title: 'Beginner', summary: 'Six weeks.', weeks: 6, needs: ['squat']}],
    maxes: undefined, start: new Date(2027, 0, 4), copy: async () => {}}});
  const cards = [...container.querySelectorAll('.card')].map(c => c.id || c.textContent?.slice(0, 20));
  expect(cards.indexOf('templates')).toBeGreaterThan(-1);
  expect(container.querySelector('#templates')!.compareDocumentPosition(container.querySelector('#plan-file')!.closest('.card')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
