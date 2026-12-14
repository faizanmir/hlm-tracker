import {describe, expect, test} from 'vitest';
import {nextFreeMonday, phaseLabel, pickBlock, planBlock, planItems, seriesTarget, trackSeries} from './block';
import type {Block, TrainDay} from './block';
import {testPlan} from './test-plan';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const train = (b: Block, w: number, d: number) => b.day(w, d) as TrainDay;

describe('planBlock', () => {
  const b = planBlock('test', testPlan(), 'plan');

  test('carries the plan basics', () => {
    expect(b).toMatchObject({id: 'test', name: 'Test block', weeks: 2, units: 'kg', distanceUnit: 'km', source: 'plan'});
    expect(b.start).toEqual(day(2027, 1, 4));
    expect(b.checkin.map(c => c.id)).toEqual(['bw', 'sleep', 'note']);
  });

  test('log IDs are prefixed with the block id, unless the block still reads legacy IDs', () => {
    expect(b.prefix).toBe('test~');
    expect(planBlock('hlm', testPlan(), 'plan', true).prefix).toBe('');
  });

  test('knows which kinds of work the plan logs', () => {
    expect(b.has).toEqual({volume: true, distance: true, time: true});
    const strengthOnly = testPlan();
    delete strengthOnly.days['w1-thu'];
    expect(planBlock('s', strengthOnly, 'plan').has).toEqual({volume: true, distance: false, time: false});
  });

  test('week details come from weekMeta, with defaults for unlisted weeks', () => {
    expect(b.wk(1)).toEqual({label: 'Base', ph: 'int', n: 1, deload: false, test: false, rule: 'Stay at RPE 7.', scheme: '3 × 5'});
    expect(b.wk(2)).toEqual({label: 'Week 2', ph: 'vol', deload: false, test: false, rule: '', scheme: ''});
    expect(b.rule(1)).toBe('Stay at RPE 7.');
    expect(b.scheme(2)).toBe('');
  });

  test('an unknown phase falls back to volume', () => {
    const p = testPlan();
    p.weekMeta = {'1': {ph: 'peak' as never}};
    expect(planBlock('x', p, 'plan').wk(1).ph).toBe('vol');
  });

  test('unlisted days are rest days; listed rest and recovery days keep their text', () => {
    expect(b.day(1, 1)).toEqual({type: 'rest', title: 'Rest', text: 'Rest day.'});
    expect(b.day(2, 6)).toEqual({type: 'rest', title: 'Off', text: 'Sleep in.'});
    expect(b.day(1, 2)).toEqual({type: 'recovery', title: 'Active recovery', text: 'Walk 30 min.'});
  });

  test('percent loads resolve from refs and round to the plan step; plus is added after rounding', () => {
    const sets = train(b, 1, 0).items[0].sets;
    expect(sets.map(s => s.load)).toEqual([75, 82.5, 50]);
    expect(sets[1].spec).toEqual({pct: 0.8, of: 'bench', plus: 2.5});
    expect(sets[2].opt).toBe(true);
  });

  test('a load whose ref has no value yet is null; text loads stay text', () => {
    expect(train(b, 1, 0).items[1].sets[0].load).toBeNull();
    expect(train(b, 1, 0).items[2].sets[0].load).toBe('Bodyweight');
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
  const at = (id: string, start: string) => planBlock(id, {...testPlan(), start}, 'plan');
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

describe('seriesTarget', () => {
  const b = planBlock('test', testPlan(), 'plan');
  test('the heaviest numeric target and its day', () => expect(seriesTarget(b, 1, 'Bench')).toEqual({d: 0, load: 82.5}));
  test('a series whose loads are all unresolved has no load', () => expect(seriesTarget(b, 1, 'Row')).toEqual({d: 0, load: null}));
  test('on a singles day there is no load target', () => expect(seriesTarget(b, 2, 'Bench')).toEqual({d: 0, load: null}));
  test('a series not trained that week is null', () => expect(seriesTarget(b, 2, 'Row')).toBeNull());
});

test('phaseLabel shows the phase number when there is one', () => {
  expect(phaseLabel({n: 2, label: 'Intensity'})).toBe('Phase 2 Intensity');
  expect(phaseLabel({label: 'Deload'})).toBe('Deload');
});

test('planItems lists every training-day exercise with its week, in plan order', () => {
  expect(planItems(testPlan()).map(x => `${x.w}:${x.it.id}`)).toEqual(['1:bench', '1:row', '1:dips', '1:run', '2:bench-single']);
});
