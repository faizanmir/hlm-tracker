// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import type {Profile as ProfileData} from '../../program.js';
import {Profile} from './Profile';

afterEach(cleanup);

const account = {name: 'Sam Lifter', email: 'sam@example.com', photo: null};
function setup(profile: ProfileData = {}) {
  const actions = {set: vi.fn(), commit: vi.fn(), close: vi.fn(), signOut: vi.fn()};
  return {...render(<Profile account={account} profile={profile} actions={actions} />), actions};
}
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

test('the Google account is shown read-only', () => {
  setup();
  expect(screen.getByRole('heading', {name: 'Sam Lifter'})).toBeTruthy();
  expect(screen.getByText(/sam@example\.com · signed in with Google/)).toBeTruthy();
});

test('stored details, maxes, goals and notes fill the fields; missing ones are empty', () => {
  setup({weightClass: '83 kg', heightCm: 178, birthDate: '1995-06-30', trainingYears: 6, maxes: {squat: 182.5, bench: null}, goals: 'Total 500'});
  expect([field('Weight class').value, field('Height (cm)').value, field('Date of birth').value, field('Years training').value])
    .toEqual(['83 kg', '178', '1995-06-30', '6']);
  expect([field('Squat (kg)').value, field('Bench (kg)').value, field('Deadlift (kg)').value]).toEqual(['182.5', '', '']);
  expect([field('Goals').value, field('Notes').value]).toEqual(['Total 500', '']);
});

test('typing a max sends it as a number under maxes; leaving the field commits', async () => {
  const {actions} = setup();
  await userEvent.type(field('Squat (kg)'), '180');
  expect(actions.set).toHaveBeenLastCalledWith({maxes: {squat: 180}});
  await userEvent.tab();
  expect(actions.commit).toHaveBeenCalledTimes(1);
});

test('clearing a number field clears it; text that is not a number yet is not sent', async () => {
  const {actions} = setup({heightCm: 178});
  await userEvent.clear(field('Height (cm)'));
  expect(actions.set).toHaveBeenLastCalledWith({heightCm: null});
  actions.set.mockClear();
  await userEvent.type(field('Height (cm)'), 'x');
  expect(actions.set).not.toHaveBeenCalled();
});

test('text fields send what is typed; emptied, they clear', async () => {
  const {actions} = setup({goals: 'a'});
  await userEvent.type(field('Notes'), 'Left trap');
  expect(actions.set).toHaveBeenLastCalledWith({notes: 'Left trap'});
  await userEvent.clear(field('Goals'));
  expect(actions.set).toHaveBeenLastCalledWith({goals: null});
});

test('Done closes the profile and Sign out signs out', async () => {
  const {actions} = setup();
  await userEvent.click(screen.getByRole('button', {name: 'Done'}));
  await userEvent.click(screen.getByRole('button', {name: 'Sign out'}));
  expect(actions.close).toHaveBeenCalled();
  expect(actions.signOut).toHaveBeenCalled();
});

test('bar and plates: the bar is a number; plate pairs are sent as the whole list, and only as whole numbers', async () => {
  const {actions} = setup({bar: 20, plates: [{weight: 25, pairs: 4}, {weight: 2, pairs: 1}]});
  expect(field('Bar (kg)').value).toBe('20');
  expect(field('25 kg').value).toBe('4');
  expect(field('2 kg').value).toBe('1');
  expect(field('20 kg').value).toBe('');
  await userEvent.type(field('20 kg'), '2');
  expect(actions.set).toHaveBeenLastCalledWith({plates: [{weight: 25, pairs: 4}, {weight: 20, pairs: 2}, {weight: 2, pairs: 1}]});
  actions.set.mockClear();
  await userEvent.type(field('15 kg'), '1.5');
  const sent = actions.set.mock.calls.map(c => c[0].plates.find((p: {weight: number}) => p.weight === 15)?.pairs);
  expect(sent.every(n => n === 1)).toBe(true);
  expect(actions.set).toHaveBeenLastCalledWith({plates: [{weight: 25, pairs: 4}, {weight: 15, pairs: 1}, {weight: 2, pairs: 1}]});
  await userEvent.clear(field('25 kg'));
  expect(actions.set).toHaveBeenLastCalledWith({plates: [{weight: 2, pairs: 1}]});
  await userEvent.clear(field('Bar (kg)'));
  expect(actions.set).toHaveBeenLastCalledWith({bar: null});
});
