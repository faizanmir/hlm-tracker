import {afterEach, describe, expect, test} from 'vitest';
import {dateOf, startOfDay, weekDayOf} from './dates';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const originalTZ = process.env.TZ;
afterEach(() => { process.env.TZ = originalTZ; });

describe('weekDayOf', () => {
  const start = day(2027, 1, 4); // a Monday

  test('the start date is week 1, Monday', () => {
    expect(weekDayOf(start, start)).toEqual({w: 1, d: 0});
  });

  test('the Sunday of week 1 and the Monday of week 2', () => {
    expect(weekDayOf(start, day(2027, 1, 10))).toEqual({w: 1, d: 6});
    expect(weekDayOf(start, day(2027, 1, 11))).toEqual({w: 2, d: 0});
  });

  test('days before the start fall in week 0 or earlier, with a weekday from 0 to 6', () => {
    expect(weekDayOf(start, day(2027, 1, 3))).toEqual({w: 0, d: 6});
    expect(weekDayOf(start, day(2026, 12, 28))).toEqual({w: 0, d: 0});
    expect(weekDayOf(start, day(2026, 12, 27))).toEqual({w: -1, d: 6});
  });

  test('a daylight-saving change inside the block does not shift the day', () => {
    process.env.TZ = 'Europe/London';
    // Clocks go forward on Sun 28 Mar 2027 and back on Sun 31 Oct 2027.
    expect(weekDayOf(day(2027, 3, 22), day(2027, 3, 29))).toEqual({w: 2, d: 0});
    expect(weekDayOf(day(2027, 10, 25), day(2027, 11, 1))).toEqual({w: 2, d: 0});
  });
});

describe('dateOf', () => {
  test('counts weeks and days from the start', () => {
    expect(dateOf(day(2027, 1, 4), 1, 0)).toEqual(day(2027, 1, 4));
    expect(dateOf(day(2027, 1, 4), 2, 6)).toEqual(day(2027, 1, 17));
  });

  test('crosses month and year ends', () => {
    expect(dateOf(day(2026, 12, 28), 1, 6)).toEqual(day(2027, 1, 3));
  });
});

test('startOfDay drops the time and leaves its input alone', () => {
  const now = new Date(2027, 0, 5, 17, 42, 9);
  expect(startOfDay(now)).toEqual(day(2027, 1, 5));
  expect(now.getHours()).toBe(17);
});
