// @vitest-environment jsdom
import {act, cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import type {Rest} from '../model/rest';
import {startRest} from '../model/rest';
import type {Clock} from '../restDevice';
import {RestTimer} from './RestTimer';

afterEach(cleanup);

// A clock the test moves by hand: advance() moves the time and fires every ticker, as setInterval would; move() only
// moves the time, as happens between two ticks.
function fakeClock(start = 0) {
  let t = start;
  const tickers = new Set<() => void>();
  const c: Clock = {now: () => t, every: (_ms, fn) => { tickers.add(fn); return () => tickers.delete(fn); }};
  return {clock: c, advance: (ms: number) => act(() => { t += ms; tickers.forEach(fn => fn()); }), move: (ms: number) => { t += ms; }, tickers};
}

function setup(rest: Rest = startRest(0, 90, 'Bench Press · set 2'), start = 0) {
  const f = fakeClock(start), actions = {onAdd: vi.fn(), onClose: vi.fn(), onEnd: vi.fn()};
  const view = render(<RestTimer rest={rest} clock={f.clock} {...actions} />);
  const rerender = (r: Rest) => view.rerender(<RestTimer rest={r} clock={f.clock} {...actions} />);
  return {...f, actions, rerender, unmount: view.unmount};
}
const left = () => screen.getByRole('timer').querySelector('#rest-left')!.textContent;

test('counts down from the rest time and says what it follows', () => {
  const {advance} = setup();
  expect(left()).toBe('1:30');
  expect(screen.getByText('after Bench Press · set 2')).toBeTruthy();
  advance(31_000);
  expect(left()).toBe('0:59');
});

test('at zero it rings once, says the rest is over and offers Dismiss', () => {
  const {advance, actions} = setup();
  advance(89_500);
  expect(actions.onEnd).not.toHaveBeenCalled();
  advance(500);
  expect(left()).toBe('0:00');
  expect(screen.getByText('Rest over')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Dismiss'})).toBeTruthy();
  advance(5_000);
  expect(actions.onEnd).toHaveBeenCalledTimes(1);
});

test('more time on a rest that is over can ring again', () => {
  const rest = startRest(0, 10, 'Squat · set 1');
  const {advance, actions, rerender} = setup(rest);
  advance(10_000);
  expect(actions.onEnd).toHaveBeenCalledTimes(1);
  rerender({...rest, seconds: 40});
  expect(left()).toBe('0:30');
  advance(30_000);
  expect(actions.onEnd).toHaveBeenCalledTimes(2);
});

test('a new rest shows its full time at once, even between ticks', () => {
  const {advance, move, rerender} = setup(startRest(0, 90, 'Bench Press · set 1'));
  advance(10_000);
  move(200);
  rerender(startRest(10_200, 3, 'Bench Press · set 2'));
  expect(left()).toBe('0:03');
});

test('+30 s and Skip call their actions', async () => {
  const {actions} = setup();
  await userEvent.click(screen.getByRole('button', {name: '+30 s'}));
  await userEvent.click(screen.getByRole('button', {name: 'Skip'}));
  expect(actions.onAdd).toHaveBeenCalledWith(30);
  expect(actions.onClose).toHaveBeenCalledTimes(1);
});

test('stops ticking when it leaves the page', () => {
  const {tickers, unmount} = setup();
  expect(tickers.size).toBe(1);
  unmount();
  expect(tickers.size).toBe(0);
});
