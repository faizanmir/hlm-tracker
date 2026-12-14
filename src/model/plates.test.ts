import {describe, expect, test} from 'vitest';
import {plateRows, withPairs} from './plates';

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
