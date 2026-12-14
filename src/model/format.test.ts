import {describe, expect, test} from 'vitest';
import {fmt, fmtTime, parseTime, scaleRange, fmtSet, fmtVol} from './format';

describe('fmt', () => {
  test('whole numbers have no decimals', () => expect(fmt(100)).toBe('100'));
  test('keeps up to two decimals and drops trailing zeros', () => {
    expect(fmt(92.5)).toBe('92.5');
    expect(fmt(1.005)).toBe('1');
    expect(fmt(2.345)).toBe('2.35');
    expect(fmt(0.1 + 0.2)).toBe('0.3');
  });
  test('text passes through unchanged', () => expect(fmt('RPE 8')).toBe('RPE 8'));
});

describe('parseTime', () => {
  test('empty or blank is null', () => {
    expect(parseTime('')).toBeNull();
    expect(parseTime('   ')).toBeNull();
    expect(parseTime(undefined)).toBeNull();
    expect(parseTime(null)).toBeNull();
  });
  test('a plain number is minutes', () => {
    expect(parseTime('25')).toBe(1500);
    expect(parseTime('2.5')).toBe(150);
  });
  test('m:ss and h:mm:ss', () => {
    expect(parseTime('25:30')).toBe(1530);
    expect(parseTime('1:05:00')).toBe(3900);
    expect(parseTime(' 0:59 ')).toBe(59);
  });
  test('anything else is null', () => {
    expect(parseTime('1:5')).toBeNull();
    expect(parseTime('abc')).toBeNull();
    expect(parseTime('1:00:00:00')).toBeNull();
  });
});

describe('fmtTime', () => {
  test('under an hour is m:ss', () => {
    expect(fmtTime(0)).toBe('0:00');
    expect(fmtTime(59)).toBe('0:59');
    expect(fmtTime(1530)).toBe('25:30');
  });
  test('from an hour up is h:mm:ss', () => {
    expect(fmtTime(3600)).toBe('1:00:00');
    expect(fmtTime(3900)).toBe('1:05:00');
  });
  test('rounds to the second', () => expect(fmtTime(59.6)).toBe('1:00'));
  test('round-trips with parseTime', () => expect(fmtTime(parseTime('1:23:45')!)).toBe('1:23:45'));
});

test('scaleRange is 1 to 5 unless the field says otherwise', () => {
  expect(scaleRange({})).toEqual([1, 5]);
  expect(scaleRange({min: 0, max: 10})).toEqual([0, 10]);
});

describe('fmtSet', () => {
  test('load, reps and RPE', () => expect(fmtSet({w: 102.5, r: 3, rpe: 8.5})).toBe('102.5 × 3 @ 8.5'));
  test('no RPE logged', () => expect(fmtSet({w: 80, r: 5, rpe: ''})).toBe('80 × 5'));
  test('no set', () => expect(fmtSet(null)).toBe('–'));
});

describe('fmtVol', () => {
  test('tonnes from 1000 kg, one decimal', () => expect(fmtVol(12345, 'kg')).toBe('12.3 t'));
  test('below 1000 kg in kg', () => expect(fmtVol(999, 'kg')).toBe('999 kg'));
  test('pounds never become tonnes', () => expect(fmtVol(5000, 'lb')).toBe('5000 lb'));
});
