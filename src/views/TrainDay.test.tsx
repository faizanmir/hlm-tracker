// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {planBlock} from '../model/block';
import {logsOf} from '../model/logs';
import type {Session} from '../model/logs';
import {testPlan} from '../model/test-plan';
import {TrainDay} from './TrainDay';

afterEach(cleanup);

const plan = testPlan();
(plan.days['w1-mon'] as {items: {extra?: object[]}[]}).items[0].extra = [
  {id: 'speed', label: 'Bar speed', type: 'choice', options: ['Fast', 'Slow']}, {id: 'cue', label: 'Cue', type: 'text'}];
const block = planBlock('t', plan, 'plan');

function setup(week: number, day: number, sessions: Record<string, Session> = {}) {
  const actions = {toggleWarm: vi.fn(), tickSet: vi.fn(), typeSet: vi.fn(), setExtra: vi.fn(), setNotes: vi.fn(), toggleDone: vi.fn(), commit: vi.fn()};
  return {...render(<TrainDay block={block} logs={logsOf(block, sessions, {})} week={week} day={day} actions={actions} />), actions};
}

test('the heading gives week, day, date, phase, title and the week rule', () => {
  setup(1, 0);
  expect(screen.getByText('Week 1 · Mon 4 Jan')).toBeTruthy();
  expect(screen.getByRole('heading', {name: 'Upper'})).toBeTruthy();
  expect(screen.getByText('Stay at RPE 7.')).toBeTruthy();
});

test('a rest day shows its text and notes, and no done button', () => {
  setup(2, 6);
  expect(screen.getByText('Sleep in.')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByLabelText('Notes')).toBeTruthy();
});

test('a recovery day can be marked done', async () => {
  const {actions} = setup(1, 2, {'t~w1-wed': {done: true}});
  const btn = screen.getByRole('button', {name: '✓ Recovery done'});
  await userEvent.click(btn);
  expect(actions.toggleDone).toHaveBeenCalled();
});

test('the plan warm-up shows with its ticks, and an item ticks', async () => {
  const {actions} = setup(1, 0, {'t~w1-mon': {warm: {'0': true}}});
  const items = screen.getAllByRole('button').filter(b => b.classList.contains('tick'));
  expect(items.map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['✓ Bike 5 min', 'true']]);
  await userEvent.click(items[0]);
  expect(actions.toggleWarm).toHaveBeenCalledWith(0);
});

test('a day with its own warm-up shows that instead of the plan\'s', () => {
  setup(1, 3);
  expect(screen.getAllByRole('button').filter(b => b.classList.contains('tick')).map(b => b.textContent)).toEqual(['Jog 2 min']);
});

test('each exercise shows its prescription, with numbers in bold', () => {
  const {container} = setup(1, 0);
  const rx = [...container.querySelectorAll('.rx')];
  expect(rx.map(r => r.textContent)).toEqual(['3 × 5/3/10 · ramp', '1 × 8 · 70% Row max', '1 × 8-10 · Bodyweight']);
  expect(container.querySelector('.row .tg strong')?.textContent).toBe('75');
});

test('typing a set field sends the trimmed value', async () => {
  const {actions} = setup(1, 0);
  await userEvent.type(screen.getByLabelText('Bench set 1 weight'), '80 ');
  expect(actions.typeSet).toHaveBeenLastCalledWith(expect.objectContaining({id: 'bench'}), 0, 'w', '80');
});

test('ticked sets are marked, and the check button ticks', async () => {
  const {actions, container} = setup(1, 0, {'t~w1-mon': {sets: {bench: {'1': {w: '82.5', r: '3', done: true}}}}});
  expect([...container.querySelectorAll('.row')].slice(0, 3).map(r => r.className)).toEqual(['row', 'row done', 'row opt']);
  expect((screen.getByLabelText('Bench set 2 weight') as HTMLInputElement).value).toBe('82.5');
  await userEvent.click(document.getElementById('c-1-0-bench-0')!);
  expect(actions.tickSet).toHaveBeenCalledWith(expect.objectContaining({id: 'bench'}), 0);
  expect(screen.getByText('1/4 sets ticked')).toBeTruthy();
});

test('without a log for last week\'s set there is no last-week line', () => {
  const {container} = setup(1, 0);
  expect(container.querySelector('.prev')).toBeNull();
});

test('last week\'s set is shown under this week\'s, with the change', () => {
  const twoWeeks = planBlock('t', {...plan, days: {...plan.days, 'w2-mon': plan.days['w1-mon']}}, 'plan');
  const sessions = {'t~w1-mon': {sets: {bench: {'0': {w: '75', r: '5', rpe: '7'}}}}, 't~w2-mon': {sets: {bench: {'0': {w: '77.5'}}}}};
  const {container} = render(<TrainDay block={twoWeeks} logs={logsOf(twoWeeks, sessions, {})} week={2} day={0}
    actions={{toggleWarm: vi.fn(), tickSet: vi.fn(), typeSet: vi.fn(), setExtra: vi.fn(), setNotes: vi.fn(), toggleDone: vi.fn(), commit: vi.fn()}} />);
  const prev = container.querySelector('#pv-2-0-bench-0')!;
  expect(prev.textContent).toBe('Last week (W1): 75 × 5 @ 7 · ▲ +2.5 kg');
  expect(prev.querySelector('.up')?.textContent).toBe('▲ +2.5 kg');
});

test('extra fields show the saved value and send changes', async () => {
  const {actions} = setup(1, 0, {'t~w1-mon': {extra: {bench: {speed: 'Slow', cue: 'chest up'}}}});
  const speed = screen.getByLabelText('Bar speed') as HTMLSelectElement;
  expect(speed.value).toBe('Slow');
  await userEvent.selectOptions(speed, 'Fast');
  expect(actions.setExtra).toHaveBeenCalledWith('bench', 'speed', 'Fast');
  expect((screen.getByLabelText('Cue') as HTMLInputElement).value).toBe('chest up');
});

test('session notes, and the done button with the count of ticked sets', async () => {
  const {actions} = setup(1, 0, {'t~w1-mon': {notes: 'felt good', done: true}});
  expect((screen.getByLabelText('Session notes') as HTMLTextAreaElement).value).toBe('felt good');
  await userEvent.type(screen.getByLabelText('Session notes'), '!');
  expect(actions.setNotes).toHaveBeenLastCalledWith('felt good!');
  await userEvent.click(screen.getByRole('button', {name: '✓ Session complete'}));
  expect(actions.toggleDone).toHaveBeenCalled();
  expect(actions.commit).toHaveBeenCalledTimes(1);
});

test('a singles day shows the max estimate card', () => {
  setup(2, 0, {'t~w2-mon': {sets: {'bench-single': {'0': {w: '95', r: '1', rpe: '9', done: true}}}}});
  expect(screen.getByText('Max estimate · Bench')).toBeTruthy();
  expect(screen.getByText('100 kg est. max')).toBeTruthy();
  expect(screen.getByText('(+0 vs current input)')).toBeTruthy();
});

test('without a ticked single the estimate card says what to do', () => {
  setup(2, 0);
  expect(screen.getByText('Tick your singles with their RPE and the estimate appears here.')).toBeTruthy();
});
