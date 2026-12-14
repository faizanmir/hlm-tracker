import {describe, expect, test} from 'vitest';
import {bars, CHART, line, lineRange, valueY, weekX} from './charts';

const plotWidth = CHART.width - CHART.padLeft - CHART.padRight;
const bottom = CHART.height - CHART.padBottom;

test('weeks sit in equal slots, each at its centre', () => {
  expect(weekX(1, 4)).toBe(CHART.padLeft + plotWidth / 8);
  expect(weekX(4, 4)).toBe(CHART.width - CHART.padRight - plotWidth / 8);
});

describe('valueY', () => {
  test('lo is at the bottom, hi at the top', () => {
    expect(valueY(0, 0, 10)).toBe(bottom);
    expect(valueY(10, 0, 10)).toBe(CHART.padTop);
  });
  test('a flat axis puts the value in the middle', () => expect(valueY(5, 5, 5)).toBe((bottom + CHART.padTop) / 2));
});

describe('bars', () => {
  test('weeks with no value or zero get no bar', () => {
    expect(bars([0, null, 5, undefined], 4).bars.map(b => b.week)).toEqual([3]);
  });
  test('the axis runs to the largest value, and the largest bar fills the plot height', () => {
    const r = bars([5, 10], 2);
    expect(r.hi).toBe(10);
    expect(r.bars[1]).toMatchObject({y: CHART.padTop, height: bottom - CHART.padTop});
    expect(r.bars[0].height).toBeCloseTo((bottom - CHART.padTop) / 2);
  });
  test('with nothing logged the axis still runs to 1', () => expect(bars([0, 0], 2)).toEqual({hi: 1, bars: []}));
  test('bars are 60% of the slot, centred on the week', () => {
    const b = bars([3], 1).bars[0];
    expect(b.width).toBeCloseTo(plotWidth * 0.6);
    expect(b.x + b.width / 2).toBeCloseTo(weekX(1, 1));
  });
});

describe('lineRange', () => {
  test('nothing logged gives no range', () => expect(lineRange([null, undefined])).toBeNull());
  test('a fixed range is used as is', () => expect(lineRange([3], [1, 5])).toEqual([1, 5]));
  test('the data range is padded by at least 1 and rounded outwards', () => {
    expect(lineRange([3, 5])).toEqual([2, 6]);
    expect(lineRange([100, 120.5])).toEqual([96, 124]);
  });
  test('a single value still gets a range', () => expect(lineRange([7])).toEqual([6, 8]));
});

describe('line', () => {
  test('points for weeks with a value only', () => {
    expect(line([1, null, 3], 3, 0, 4).points.map(p => [p.week, p.value])).toEqual([[1, 1], [3, 3]]);
  });
  test('the path breaks at a missing week and joins consecutive ones', () => {
    const d = line([1, null, 2, 3], 4, 0, 4).path;
    expect(d.match(/[ML]/g)).toEqual(['M', 'M', 'L']);
  });
  test('path coordinates have one decimal', () => {
    expect(line([2], 1, 0, 4).path).toBe(` M${weekX(1, 1).toFixed(1)} ${valueY(2, 0, 4).toFixed(1)}`);
  });
  test('nothing logged gives an empty path', () => expect(line([null], 1, 0, 1)).toEqual({path: '', points: []}));
});
