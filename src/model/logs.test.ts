import {describe, expect, test} from 'vitest';
import {autoDone, extraVal, legacyToStandard, LEGACY_LOG, logsOf, merge, missingIn, sessionId, weekId} from './logs';
import type {Session} from './logs';

describe('log IDs', () => {
  test('sessions are {prefix}w{week}-{day}, weeks are {prefix}w{week}', () => {
    expect(sessionId({prefix: 'base~'}, 3, 0)).toBe('base~w3-mon');
    expect(sessionId({prefix: 'base~'}, 11, 6)).toBe('base~w11-sun');
    expect(weekId({prefix: 'base~'}, 3)).toBe('base~w3');
    expect(sessionId({prefix: ''}, 4, 2)).toBe('w4-wed');
  });

  test('logsOf reads only the given block', () => {
    const s = {'base~w1-mon': {notes: 'mine'}, 'other~w1-mon': {notes: 'theirs'}};
    const w = {'base~w1': {bw: '80'}};
    const logs = logsOf({prefix: 'base~'}, s, w);
    expect(logs.session(1, 0)?.notes).toBe('mine');
    expect(logs.session(1, 1)).toBeUndefined();
    expect(logs.week(1)).toEqual({bw: '80'});
  });

  test('legacy IDs are the unprefixed session and week IDs only', () => {
    for (const id of ['w4-mon', 'w11-sun', 'w4']) expect(LEGACY_LOG.test(id)).toBe(true);
    for (const id of ['hlm~w4-mon', 'w4-xyz', 'main', 'w-mon']) expect(LEGACY_LOG.test(id)).toBe(false);
  });
});

describe('merge', () => {
  test('merges nested objects in place and returns the target', () => {
    const t: Record<string, unknown> = {sets: {bench: {'0': {w: '100', done: true}}}, notes: 'a'};
    const r = merge(t, {sets: {bench: {'0': {r: '5'}, '1': {w: '90'}}}});
    expect(r).toBe(t);
    expect(t).toEqual({sets: {bench: {'0': {w: '100', done: true, r: '5'}, '1': {w: '90'}}}, notes: 'a'});
  });
  test('values that are not plain objects replace what was there', () => {
    expect(merge({a: {x: 1}, b: [1, 2]}, {a: 'text', b: [3]})).toEqual({a: 'text', b: [3]});
  });
  test('an object replaces a non-object', () => expect(merge({a: 'x'}, {a: {y: 1}})).toEqual({a: {y: 1}}));
});

describe('legacyToStandard', () => {
  test('moves bar speed and trap notes into extra, keyed by exercise', () => {
    const d = {sets: {}, speed: {'bench-top': 'Fast'}, trap: {'bench-top': 'fine', 'dead-top': 'tight'}, notes: 'ok'};
    expect(legacyToStandard('sessions', d)).toEqual({sets: {}, notes: 'ok',
      extra: {'bench-top': {speed: 'Fast', trap: 'fine'}, 'dead-top': {trap: 'tight'}}});
  });
  test('extra already in the document wins over the legacy value', () => {
    const d = {speed: {bench: 'Slow'}, extra: {bench: {speed: 'Fast'}}};
    expect(legacyToStandard('sessions', d)).toEqual({extra: {bench: {speed: 'Fast'}}});
  });
  test('leaves its input unchanged', () => {
    const d = {speed: {bench: 'Fast'}};
    legacyToStandard('sessions', d);
    expect(d).toEqual({speed: {bench: 'Fast'}});
  });
  test('week documents and sessions without legacy fields pass through', () => {
    const w = {bw: '80', speed: {x: 'y'}};
    expect(legacyToStandard('weeks', w)).toBe(w);
    expect(legacyToStandard('sessions', {notes: 'n'})).toEqual({notes: 'n'});
  });
});

describe('missingIn', () => {
  test('everything is missing from nothing', () => {
    expect(missingIn({a: 1, b: {c: 2}}, undefined)).toEqual({a: 1, b: {c: 2}});
  });
  test('only fields the destination lacks; its own values are never overwritten', () => {
    const src = {sets: {bench: {'0': {w: '100', r: '5'}, '1': {w: '90'}}}, notes: 'old'};
    const dst = {sets: {bench: {'0': {w: '102.5'}}}, notes: 'new'};
    expect(missingIn(src, dst)).toEqual({sets: {bench: {'0': {r: '5'}, '1': {w: '90'}}}});
  });
  test('nothing missing gives an empty fragment', () => expect(missingIn({a: {b: 1}}, {a: {b: 2}})).toEqual({}));
});

describe('extraVal', () => {
  const s: Session = {extra: {bench: {speed: 'Fast'}}, speed: {bench: 'Slow', dead: 'Grind'}, trap: {dead: 'tight'}};
  test('the extra value when there is one', () => expect(extraVal(s, 'bench', 'speed')).toBe('Fast'));
  test('else the legacy bar speed or trap value', () => {
    expect(extraVal(s, 'dead', 'speed')).toBe('Grind');
    expect(extraVal(s, 'dead', 'trap')).toBe('tight');
  });
  test('other fields have no legacy fallback', () => expect(extraVal({notes: 'x'} as Session, 'dead', 'notes')).toBe(''));
  test('nothing logged is empty', () => {
    expect(extraVal(undefined, 'bench', 'speed')).toBe('');
    expect(extraVal({}, 'bench', 'speed')).toBe('');
  });
});

describe('autoDone', () => {
  const ex = {id: 'bench', need: ['w', 'r'] as ('w' | 'r')[]};
  const session = (set: Record<string, unknown>): Session => ({sets: {bench: {'0': set}}});

  test('ticks once every needed field has a value', () => {
    expect(autoDone(session({w: '100'}), ex, 0, 'r', '5')).toBe(true);
  });
  test('no change while a needed field is still empty', () => {
    expect(autoDone(session({}), ex, 0, 'w', '100')).toBeNull();
    expect(autoDone({}, ex, 0, 'w', '100')).toBeNull();
  });
  test('RPE never ticks or unticks', () => {
    expect(autoDone(session({w: '100', r: '5'}), ex, 0, 'rpe', '8')).toBeNull();
    expect(autoDone(session({w: '100', r: '5', done: true}), ex, 0, 'rpe', '')).toBeNull();
  });
  test('clearing a needed field of a ticked set unticks it', () => {
    expect(autoDone(session({w: '100', r: '5', done: true}), ex, 0, 'w', '')).toBe(false);
  });
  test('a set ticked by hand without kg stays ticked while reps are typed', () => {
    expect(autoDone(session({done: true}), ex, 0, 'r', '12')).toBeNull();
  });
  test('cardio needs time and distance', () => {
    const run = {id: 'run', need: ['time', 'dist'] as ('time' | 'dist')[]};
    expect(autoDone({sets: {run: {'0': {time: '25:00'}}}}, run, 0, 'dist', '5')).toBe(true);
  });
});
