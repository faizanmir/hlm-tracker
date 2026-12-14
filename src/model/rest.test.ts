import {describe, expect, test} from 'vitest';
import {addRestTime, clock, restAfterTick, restLeft, startRest} from './rest';

describe('restLeft', () => {
  const r = startRest(10_000, 90, 'Bench · set 1');
  test('the full time at the start', () => expect(restLeft(r, 10_000)).toBe(90));
  test('rounds up part seconds, so 0 means over', () => {
    expect(restLeft(r, 10_001)).toBe(90);
    expect(restLeft(r, 99_999)).toBe(1);
    expect(restLeft(r, 100_000)).toBe(0);
  });
  test('never below zero', () => expect(restLeft(r, 500_000)).toBe(0));
});

describe('addRestTime', () => {
  const r = startRest(0, 60, 'Squat · set 2');
  test('+30 s adds to the rest', () => expect(restLeft(addRestTime(r, 30, 20_000), 20_000)).toBe(70));
  test('added to a rest that is over, the time counts from now', () => expect(restLeft(addRestTime(r, 30, 120_000), 120_000)).toBe(30));
  test('taking time off never ends up before now', () => expect(restLeft(addRestTime(r, -90, 20_000), 20_000)).toBe(0));
  test('leaves the original unchanged', () => {
    addRestTime(r, 30, 0);
    expect(r.seconds).toBe(60);
  });
});

describe('restAfterTick', () => {
  test('starts when a set is ticked and the plan gives a rest', () =>
    expect(restAfterTick(false, true, 180, 'Bench · set 1', 5)).toEqual({startedAt: 5, seconds: 180, after: 'Bench · set 1'}));
  test('nothing when the set was already done, is unticked, or has no rest time', () => {
    expect(restAfterTick(true, true, 180, 'x', 0)).toBeNull();
    expect(restAfterTick(false, false, 180, 'x', 0)).toBeNull();
    expect(restAfterTick(false, undefined, 180, 'x', 0)).toBeNull();
    expect(restAfterTick(false, true, null, 'x', 0)).toBeNull();
    expect(restAfterTick(false, true, 0, 'x', 0)).toBeNull();
  });
});

test('clock shows m:ss', () => {
  expect(clock(0)).toBe('0:00');
  expect(clock(65)).toBe('1:05');
  expect(clock(1800)).toBe('30:00');
});
