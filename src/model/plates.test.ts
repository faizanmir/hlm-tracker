import {describe, expect, test} from 'vitest';
import {DEFAULT_PLATES, plateRows, platesFor, plateSetup, withPairs} from './plates';

describe('withPairs', () => {
  test('adds, changes and removes one weight, heaviest first, leaving the input unchanged', () => {
    const owned = [{weight: 20, pairs: 2}, {weight: 5, pairs: 1}];
    expect(withPairs(owned, 25, 4)).toEqual([{weight: 25, pairs: 4}, {weight: 20, pairs: 2}, {weight: 5, pairs: 1}]);
    expect(withPairs(owned, 20, 3)).toEqual([{weight: 20, pairs: 3}, {weight: 5, pairs: 1}]);
    expect(withPairs(owned, 5, 0)).toEqual([{weight: 20, pairs: 2}]);
    expect(withPairs(owned, 5, null)).toEqual([{weight: 20, pairs: 2}]);
    expect(owned).toEqual([{weight: 20, pairs: 2}, {weight: 5, pairs: 1}]);
  });
  test('starts from nothing', () => expect(withPairs(undefined, 10, 2)).toEqual([{weight: 10, pairs: 2}]));
});

test('plate rows are the usual weights plus any other the profile holds, heaviest first', () => {
  expect(plateRows(null)).toEqual([25, 20, 15, 10, 5, 2.5, 1.25, 0.5, 0.25]);
  expect(plateRows([{weight: 2, pairs: 1}, {weight: 20, pairs: 1}])).toEqual([25, 20, 15, 10, 5, 2.5, 2, 1.25, 0.5, 0.25]);
});


describe('platesFor', () => {
  const std = {bar: 20, plates: DEFAULT_PLATES};
  test('exact loads use the fewest plates, and on a tie the heavier ones, listed heaviest first', () => {
    expect(platesFor(140, std)).toEqual({kind: 'plates', perSide: [25, 25, 10], loaded: 140, short: 0});
    expect(platesFor(102.5, std)).toEqual({kind: 'plates', perSide: [25, 15, 1.25], loaded: 102.5, short: 0});
    expect(platesFor(60, std)).toEqual({kind: 'plates', perSide: [20], loaded: 60, short: 0});
  });
  test('the bar alone, and a load lighter than the bar', () => {
    expect(platesFor(20, std)).toEqual({kind: 'bar'});
    expect(platesFor(15, std)).toEqual({kind: 'below', bar: 20});
  });
  test('a load the plates cannot make comes as close as it can below, and says how far short', () => {
    expect(platesFor(101, std)).toEqual({kind: 'plates', perSide: [25, 15], loaded: 100, short: 1});
  });
  test('only the pairs owned are used, and a missing plate does not hide a loading that works', () => {
    // 60 per side, no 20s or 5s, one pair of 25s: greedy takes 25 + 15 + 15 = 55 and cannot add a 10, while 25 + 15 + 10 + 10
    // is exact.
    const owned = {bar: 20, plates: [{weight: 25, pairs: 1}, {weight: 15, pairs: 2}, {weight: 10, pairs: 2}]};
    expect(platesFor(140, owned)).toEqual({kind: 'plates', perSide: [25, 15, 10, 10], loaded: 140, short: 0});
    const few = {bar: 20, plates: [{weight: 20, pairs: 1}]};
    expect(platesFor(140, few)).toEqual({kind: 'plates', perSide: [20], loaded: 60, short: 80});
  });
  test('another bar weight, and small plates', () => {
    const owned = {bar: 15, plates: [{weight: 10, pairs: 2}, {weight: 0.5, pairs: 2}, {weight: 0.25, pairs: 1}]};
    expect(platesFor(37.5, owned)).toEqual({kind: 'plates', perSide: [10, 0.5, 0.5, 0.25], loaded: 37.5, short: 0});
  });
});

describe('plateSetup', () => {
  test('the profile bar and the plates owned', () =>
    expect(plateSetup({bar: 15, plates: [{weight: 20, pairs: 2}, {weight: 5, pairs: 0}]})).toEqual({bar: 15, plates: [{weight: 20, pairs: 2}]}));
  test('defaults for whatever is missing', () => {
    expect(plateSetup(undefined)).toEqual({bar: 20, plates: DEFAULT_PLATES});
    expect(plateSetup({bar: null, plates: [{weight: 5, pairs: 0}]})).toEqual({bar: 20, plates: DEFAULT_PLATES});
  });
});
