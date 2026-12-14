// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {PLAN_TEMPLATE} from '../../program.js';
import {checkUpload} from '../model/upload';
import type {UploadDraft} from '../model/upload';
import {UploadCard} from './UploadCard';
import type {UploadState} from './UploadCard';

afterEach(cleanup);

const draft: UploadDraft = {fileName: 'next.json', text: JSON.stringify(PLAN_TEMPLATE), name: 'Next', start: '2027-03-01'};
function setup(state: Partial<UploadState> = {}) {
  const actions = {chooseFile: vi.fn(), setField: vi.fn(), save: vi.fn(), cancel: vi.fn(), downloadTemplate: vi.fn()};
  const full: UploadState = {draft: null, check: null, message: null, ...state};
  return {...render(<UploadCard state={full} actions={actions} />), actions};
}

test('before a file is chosen there is no form, only the file picker and the template', async () => {
  const {actions} = setup();
  expect(screen.queryByLabelText('Program name')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Save program'})).toBeNull();
  await userEvent.click(screen.getByRole('button', {name: 'Download example plan'}));
  expect(actions.downloadTemplate).toHaveBeenCalled();
});

test('the picker takes JSON files', () => {
  const {container} = setup();
  expect((container.querySelector('#plan-file') as HTMLInputElement).accept).toBe('.json,application/json');
});

test('choosing a file passes it on and clears the picker so the same file can be chosen again', async () => {
  const {actions, container} = setup();
  const input = container.querySelector('#plan-file') as HTMLInputElement;
  const file = new File(['{}'], 'next.json', {type: 'application/json'});
  await userEvent.upload(input, file);
  expect(actions.chooseFile).toHaveBeenCalledWith(file);
  expect(input.value).toBe('');
});

test('a valid upload shows its dates and counts, and can be saved', async () => {
  const {actions} = setup({draft, check: checkUpload(draft, [], [])});
  expect(screen.getByText('File:').textContent).toBe('File: next.json');
  expect(screen.getByText('1 Mar 2027 – 7 Mar 2027 · 1 week')).toBeTruthy();
  expect(screen.queryByText(/Saving replaces it/)).toBeNull();
  const save = screen.getByRole('button', {name: 'Save program'}) as HTMLButtonElement;
  expect(save.disabled).toBe(false);
  await userEvent.click(save);
  expect(actions.save).toHaveBeenCalled();
});

test('an upload that replaces a program says so', () => {
  setup({draft, check: checkUpload(draft, [], ['next-20270301'])});
  expect(screen.getByText(/A program with this name and start date exists\. Saving replaces it\./)).toBeTruthy();
});

test('an upload with errors lists them, at most 12, and can not be saved', () => {
  const errors = Array.from({length: 14}, (_, i) => `Problem ${i + 1}`);
  setup({draft, check: {ok: false, errors}});
  expect(screen.getByText('Problem 12')).toBeTruthy();
  expect(screen.queryByText('Problem 13')).toBeNull();
  expect(screen.getByText('…and 2 more')).toBeTruthy();
  expect((screen.getByRole('button', {name: 'Save program'}) as HTMLButtonElement).disabled).toBe(true);
});

test('editing name or start passes the new value on', async () => {
  const {actions} = setup({draft, check: checkUpload(draft, [], [])});
  await userEvent.type(screen.getByLabelText('Program name'), 'x');
  expect(actions.setField).toHaveBeenLastCalledWith('name', 'Nextx');
});

test('cancel', async () => {
  const {actions} = setup({draft, check: checkUpload(draft, [], [])});
  await userEvent.click(screen.getByRole('button', {name: 'Cancel'}));
  expect(actions.cancel).toHaveBeenCalled();
});

test('a saved message and a failure message look different', () => {
  const {rerender, container} = setup({message: {ok: true, text: 'Saved "Next".'}});
  expect(container.querySelector('.ok-msg')?.textContent).toBe('Saved "Next".');
  rerender(<UploadCard state={{draft: null, check: null, message: {ok: false, text: 'Not saved – denied'}}} actions={{chooseFile: vi.fn(), setField: vi.fn(), save: vi.fn(), cancel: vi.fn(), downloadTemplate: vi.fn()}} />);
  expect(container.querySelector('.alert')?.textContent).toBe('Not saved – denied');
});
