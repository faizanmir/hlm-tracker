import {describe, expect, test} from 'vitest';
import {nextFreeMonday, pickBlock, planBlock, seriesDay, trackSeries} from './block';
import type {Block, TrainDay} from './block';
import {testPlan} from './test-plan';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const train = (b: Block, w: number, d: number) => b.day(w, d) as TrainDay;

describe('planBlock', () => {
  const b = planBlock('test', testPlan());

  test('carries the plan basics', () => {
    expect(b).toMatchObject({id: 'test', name: 'Test block', weeks: 2, units: 'kg', distanceUnit: 'km'});
    expect(b.start).toEqual(day(2027, 1, 4));
    expect(b.checkin.map(c => c.id)).toEqual(['bw', 'sleep', 'note']);
  });

  test('log IDs are prefixed with the block id', () => {
    expect(b.prefix).toBe('test~');
    expect(planBlock('hlm', testPlan()).prefix).toBe('hlm~');
  });

  test('readiness fields come from the plan; none when it asks none', () => {
    expect(b.readiness).toEqual([]);
    const p = testPlan();
    p.readiness = [{id: 'energy', label: 'Energy', type: 'scale'}];
    expect(planBlock('r', p).readiness.map(f => f.id)).toEqual(['energy']);
  });

  test("a set's rest is its own, else its exercise's, else none", () => {
    const p = testPlan();
    const items = (p.days['w1-mon'] as {items: {rest?: number; sets: {rest?: number}[]}[]}).items;
    items[0].rest = 180;
    items[0].sets[1].rest = 240;
    items[0].sets[2].rest = 0;
    const sets = train(planBlock('r', p), 1, 0).items.map(it => it.sets.map(st => st.rest));
    expect(sets).toEqual([[180, 240, 0], [null], [null]]);
  });

  test('knows which kinds of work the plan logs', () => {
    expect(b.has).toEqual({volume: true, distance: true, time: true});
    const strengthOnly = testPlan();
    delete strengthOnly.days['w1-thu'];
    expect(planBlock('s', strengthOnly).has).toEqual({volume: true, distance: false, time: false});
  });

  test('week details come from weekMeta, with defaults for unlisted weeks', () => {
    expect(b.wk(1)).toEqual({label: 'Base', rule: 'Stay at RPE 7.', scheme: '3 × 5'});
    expect(b.wk(2)).toEqual({label: 'Week 2', rule: '', scheme: ''});
    expect(b.rule(1)).toBe('Stay at RPE 7.');
    expect(b.scheme(2)).toBe('');
  });

  test('old phase fields in stored data are ignored', () => {
    const p = testPlan();
    p.weekMeta = {'1': {label: 'Peak', ph: 'int', n: 2, deload: true}};
    expect(planBlock('x', p).wk(1)).toEqual({label: 'Peak', rule: '', scheme: ''});
  });

  test('unlisted days are rest days; listed rest and recovery days keep their text', () => {
    expect(b.day(1, 1)).toEqual({type: 'rest', title: 'Rest', text: 'Rest day.'});
    expect(b.day(2, 6)).toEqual({type: 'rest', title: 'Off', text: 'Sleep in.'});
    expect(b.day(1, 2)).toEqual({type: 'recovery', title: 'Active recovery', text: 'Walk 30 min.'});
  });

  test('loads are shown as the plan wrote them: numbers and text', () => {
    const sets = train(b, 1, 0).items[0].sets;
    expect(sets.map(s => s.load)).toEqual([75, 82.5, 50]);
    expect(sets[2].opt).toBe(true);
    expect(train(b, 1, 0).items[2].sets[0].load).toBe('Bodyweight');
  });

  test('an old percent load in stored data is not worked out: the set has no load', () => {
    const p = testPlan();
    (p.days['w1-mon'].items![0].sets[0] as {load: unknown}).load = {pct: 0.75, of: 'bench'};
    expect(train(planBlock('x', p), 1, 0).items[0].sets[0].load).toBeUndefined();
  });

  test('items default to load, reps and RPE; need is every field except RPE, as log keys', () => {
    const [bench] = train(b, 1, 0).items;
    expect(bench.fields).toEqual(['load', 'reps', 'rpe']);
    expect(bench.need).toEqual(['w', 'r']);
    const [run] = train(b, 1, 3).items;
    expect(run.need).toEqual(['time', 'dist']);
  });

  test('a day warm-up wins over the plan warm-up', () => {
    expect(b.warmup(b.day(1, 3) as TrainDay)).toEqual(['Jog 2 min']);
    expect(b.warmup(b.day(1, 0) as TrainDay)).toEqual(['Bike 5 min']);
  });
});

test('trackSeries lists each track once, in order of first appearance', () => {
  expect(trackSeries(testPlan())).toEqual(['Bench', 'Row']);
  const p = testPlan();
  for (const d of Object.values(p.days)) for (const it of d.items || []) delete it.track;
  expect(trackSeries(p)).toEqual([]);
});

describe('pickBlock', () => {
  const at = (id: string, start: string) => planBlock(id, {...testPlan(), start});
  const past = at('past', '2026-11-02'), now = at('now', '2027-01-04'), next = at('next', '2027-02-01');
  const list = [past, now, next];

  test('the chosen block wins', () => expect(pickBlock(list, 'next', day(2027, 1, 5))).toBe(next));
  test('else the block running today', () => expect(pickBlock(list, undefined, day(2027, 1, 5))).toBe(now));
  test('else the last block already started', () => expect(pickBlock(list, undefined, day(2027, 1, 25))).toBe(now));
  test('else the first block', () => expect(pickBlock(list, undefined, day(2026, 1, 1))).toBe(past));
  test('a chosen id that no longer exists is ignored', () => expect(pickBlock(list, 'gone', day(2027, 1, 5))).toBe(now));
  test('no blocks, no pick', () => expect(pickBlock([], undefined, day(2027, 1, 5))).toBeUndefined());
});

describe('nextFreeMonday', () => {
  test('with no blocks it is today if a Monday, else the next Monday', () => {
    expect(nextFreeMonday([], day(2027, 1, 4))).toEqual(day(2027, 1, 4));
    expect(nextFreeMonday([], day(2027, 1, 5))).toEqual(day(2027, 1, 11));
  });
  test('after the end of the latest block', () => {
    const blocks = [{start: day(2027, 1, 4), weeks: 2}, {start: day(2027, 1, 18), weeks: 3}];
    expect(nextFreeMonday(blocks, day(2027, 1, 5))).toEqual(day(2027, 2, 8));
  });
  test('a finished block does not hold it back', () => {
    expect(nextFreeMonday([{start: day(2026, 11, 2), weeks: 2}], day(2027, 1, 5))).toEqual(day(2027, 1, 11));
  });
});

describe('seriesDay', () => {
  const b = planBlock('test', testPlan());
  test('the day of the first session of a series that week', () => expect(seriesDay(b, 1, 'Bench')).toBe(0));
  test('a series not trained that week is null', () => expect(seriesDay(b, 2, 'Row')).toBeNull());
});
