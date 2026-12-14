import {expect, test} from 'vitest';
import {planChange, withDismissed} from './change';

test('a recorded change gives its time, reason and a key for this block and time', () => {
  const c = planChange('winter', {at: '2026-12-14T08:30:00.000Z', reason: ' W5 bench -2.5 kg '});
  expect(c).toEqual({at: new Date('2026-12-14T08:30:00.000Z'), reason: 'W5 bench -2.5 kg', key: 'winter|2026-12-14T08:30:00.000Z'});
});

test('no change, or one that is not {at, reason} with a real time, gives null', () => {
  for (const bad of [undefined, null, 'x', {}, {at: '2026-12-14T08:30:00Z'}, {reason: 'r'}, {at: 'soon', reason: 'r'}, {at: 5, reason: 'r'}, {at: '2026-12-14T08:30:00Z', reason: '  '}])
    expect(planChange('b', bad)).toBeNull();
});

test('dismissed keys keep the newest 20, without repeats', () => {
  const many = Array.from({length: 25}, (_, i) => 'k' + i);
  expect(withDismissed(many, 'new')).toHaveLength(20);
  expect(withDismissed(many, 'new').slice(-1)).toEqual(['new']);
  expect(withDismissed(['a', 'b'], 'a')).toEqual(['b', 'a']);
});
