import {beforeEach, describe, expect, test} from 'vitest';
import {createStore, DEBOUNCE_MS, oneRepMaxes} from './store';
import type {Collection, DocChange, Remote, Timers} from './store';

/** Timers that only fire when the test says so. */
function manualTimers() {
  let next = 1;
  const due = new Map<number, {fn: () => void; ms: number}>();
  const timers: Timers = {
    set: (fn, ms) => { const id = next++; due.set(id, {fn, ms}); return id; },
    clear: id => { due.delete(id as number); },
  };
  return {timers, pending: () => [...due.values()].map(t => t.ms),
    runAll() { const all = [...due.values()]; due.clear(); all.forEach(t => t.fn()); }};
}

/** An in-memory Firestore for one user: records writes, lets the test deliver snapshots and settle writes. */
function fakeRemote() {
  const writes: {col: Collection; id: string; fragment: Record<string, unknown>; settle: (error?: {code: string}) => void}[] = [];
  const listeners = new Map<Collection, {onChanges: (c: DocChange[], fromCache: boolean) => void; onError: (e: {code?: string}) => void}>();
  let stopped = 0;
  const remote: Remote = {
    write: (col, id, fragment) => new Promise((resolve, reject) => {
      writes.push({col, id, fragment, settle: e => (e ? reject(e) : resolve())});
    }),
    listen: (col, onChanges, onError) => { listeners.set(col, {onChanges, onError}); return () => { stopped++; listeners.delete(col); }; },
  };
  return {remote, writes, listening: () => [...listeners.keys()], stopped: () => stopped,
    emit(col: Collection, changes: DocChange[], fromCache = false) { listeners.get(col)!.onChanges(changes, fromCache); },
    fail(col: Collection, code: string) { listeners.get(col)!.onError({code}); },
    emitAllEmpty(fromCache = false) { for (const col of [...listeners.keys()]) this.emit(col, [], fromCache); }};
}

const settled = () => new Promise(r => setTimeout(r, 0));

let t: ReturnType<typeof manualTimers>, online: boolean, statuses: string[], warnings: unknown[][];
let store: ReturnType<typeof createStore>;
beforeEach(() => {
  t = manualTimers();
  online = true;
  statuses = [];
  warnings = [];
  store = createStore({timers: t.timers, isOnline: () => online, warn: (...a) => warnings.push(a)});
  store.onStatus(s => statuses.push(s));
});

describe('signed out', () => {
  test('an edit applies locally and is never written', () => {
    store.patch('sessions', 'b~w1-mon', {notes: 'local'});
    expect(store.data.sessions['b~w1-mon']).toEqual({notes: 'local'});
    expect(t.pending()).toEqual([]);
  });
  test('nothing is loaded', () => expect(store.loaded).toBe(false));
});

describe('edits while signed in', () => {
  let r: ReturnType<typeof fakeRemote>;
  beforeEach(() => { r = fakeRemote(); store.start(r.remote); });

  test('apply locally at once and are written once, after the debounce, as one merged fragment', () => {
    store.patch('sessions', 'b~w1-mon', {sets: {bench: {'0': {w: '100'}}}});
    store.patch('sessions', 'b~w1-mon', {sets: {bench: {'0': {r: '5'}}}});
    expect(store.data.sessions['b~w1-mon']).toEqual({sets: {bench: {'0': {w: '100', r: '5'}}}});
    expect(r.writes).toEqual([]);
    expect(t.pending()).toEqual([DEBOUNCE_MS]);
    t.runAll();
    expect(r.writes.map(w => [w.col, w.id, w.fragment])).toEqual([['sessions', 'b~w1-mon', {sets: {bench: {'0': {w: '100', r: '5'}}}}]]);
  });

  test('only the changed fields are written, never the whole document', () => {
    r.emit('sessions', [{type: 'added', id: 'b~w1-mon', data: {notes: 'from server', sets: {bench: {'0': {w: '90'}}}}}]);
    store.patch('sessions', 'b~w1-mon', {sets: {bench: {'1': {w: '95'}}}});
    t.runAll();
    expect(r.writes[0].fragment).toEqual({sets: {bench: {'1': {w: '95'}}}});
    expect(store.data.sessions['b~w1-mon']).toEqual({notes: 'from server', sets: {bench: {'0': {w: '90'}, '1': {w: '95'}}}});
  });

  test('different documents are written separately', () => {
    store.patch('sessions', 'b~w1-mon', {notes: 'a'});
    store.patch('weeks', 'b~w1', {bw: '80'});
    t.runAll();
    expect(r.writes.map(w => w.col + '/' + w.id).sort()).toEqual(['sessions/b~w1-mon', 'weeks/b~w1']);
  });

  test('the fragment is copied, so changing the caller\'s object later changes nothing', () => {
    const frag = {sets: {bench: {'0': {w: '100'}}}};
    store.patch('sessions', 's', frag);
    frag.sets.bench['0'].w = '999';
    t.runAll();
    expect(r.writes[0].fragment).toEqual({sets: {bench: {'0': {w: '100'}}}});
    expect(store.data.sessions.s).toEqual({sets: {bench: {'0': {w: '100'}}}});
  });

  test('settings edits merge into the 1RM inputs', () => {
    store.patch('settings', 'main', {b: 125});
    expect(store.data.settings).toEqual({s: null, b: 125, d: null});
  });

  test('profile edits merge into the profile and are written as fragments, leaving the 1RM inputs alone', () => {
    store.patch('settings', 'profile', {maxes: {squat: 180}});
    store.patch('settings', 'profile', {maxes: {bench: 120}, goals: 'Total 500'});
    expect(store.data.profile).toEqual({maxes: {squat: 180, bench: 120}, goals: 'Total 500'});
    expect(store.data.settings).toEqual({s: null, b: null, d: null});
  });

  test('a snapshot of a document with an unsent edit is ignored; once sent, snapshots apply again', async () => {
    store.patch('sessions', 's', {notes: 'typing'});
    r.emit('sessions', [{type: 'modified', id: 's', data: {notes: 'stale'}}]);
    expect(store.data.sessions.s).toEqual({notes: 'typing'});
    t.runAll();
    r.writes[0].settle();
    await settled();
    r.emit('sessions', [{type: 'modified', id: 's', data: {notes: 'typing', done: true}}]);
    expect(store.data.sessions.s).toEqual({notes: 'typing', done: true});
  });
});

describe('snapshots', () => {
  let r: ReturnType<typeof fakeRemote>;
  beforeEach(() => { r = fakeRemote(); store.start(r.remote); });

  test('listen to all four collections', () => {
    expect(r.listening().sort()).toEqual(['programs', 'sessions', 'settings', 'weeks']);
  });

  test('added and modified documents are stored without updatedAt; removed ones are deleted', () => {
    r.emit('programs', [{type: 'added', id: 'p', data: {name: 'P', updatedAt: {seconds: 1}}}]);
    expect(store.data.programs.p).toEqual({name: 'P'});
    r.emit('programs', [{type: 'modified', id: 'p', data: {name: 'Q'}}]);
    expect(store.data.programs.p).toEqual({name: 'Q'});
    r.emit('programs', [{type: 'removed', id: 'p', data: {}}]);
    expect(store.data.programs).toEqual({});
  });

  test('settings/main becomes the 1RM inputs; other settings documents are ignored', () => {
    r.emit('settings', [{type: 'added', id: 'main', data: {s: 150, b: '0', d: 'x'}}, {type: 'added', id: 'migration', data: {hlmLogs: true}}]);
    expect(store.data.settings).toEqual({s: 150, b: null, d: null});
    expect(store.data.profile).toEqual({});
  });

  test('settings/profile becomes the profile, without updatedAt', () => {
    r.emit('settings', [{type: 'added', id: 'profile', data: {heightCm: 178, updatedAt: 'x'}}]);
    expect(store.data.profile).toEqual({heightCm: 178});
  });

  test('a removed settings document keeps the values already loaded', () => {
    r.emit('settings', [{type: 'added', id: 'main', data: {s: 150}}]);
    r.emit('settings', [{type: 'removed', id: 'main', data: {}}]);
    expect(store.data.settings.s).toBe(150);
  });

  test('loaded once every collection has sent its first snapshot, cached or not', () => {
    r.emit('sessions', [], true);
    r.emit('weeks', [], true);
    r.emit('settings', [], true);
    expect(store.loaded).toBe(false);
    r.emit('programs', [], true);
    expect(store.loaded).toBe(true);
  });

  test('subscribers hear every snapshot until they unsubscribe', () => {
    let calls = 0;
    const off = store.subscribe(() => calls++);
    r.emit('sessions', []);
    r.emit('weeks', []);
    off();
    r.emit('programs', []);
    expect(calls).toBe(2);
  });

  test('subscribers see the data already applied', () => {
    let seen: unknown;
    store.subscribe(() => { seen = store.data.weeks['b~w1']; });
    r.emit('weeks', [{type: 'added', id: 'b~w1', data: {bw: '81'}}]);
    expect(seen).toEqual({bw: '81'});
  });
});

describe('sync status', () => {
  let r: ReturnType<typeof fakeRemote>;
  beforeEach(() => { r = fakeRemote(); store.start(r.remote); });

  test('Syncing… on start, Synced on the first server snapshot', () => {
    r.emit('sessions', [], true);
    expect(statuses).toEqual(['Syncing…']);
    r.emit('sessions', []);
    expect(statuses).toEqual(['Syncing…', 'Synced']);
  });

  test('Synced when the server confirms the cached data with no document changes', () => {
    r.emit('weeks', [{type: 'added', id: 'b~w1', data: {bw: '80'}}], true);
    expect(store.status).toBe('Syncing…');
    r.emit('weeks', []);
    expect(store.status).toBe('Synced');
    expect(store.data.weeks['b~w1']).toEqual({bw: '80'});
  });

  test('a snapshot with no document changes redraws only when it is the first for its collection', () => {
    let redraws = 0;
    store.subscribe(() => redraws++);
    r.emit('weeks', [], true);
    expect(redraws).toBe(1);
    r.emit('weeks', []);
    r.emit('weeks', []);
    expect(redraws).toBe(1);
    r.emit('weeks', [{type: 'added', id: 'b~w1', data: {bw: '80'}}]);
    expect(redraws).toBe(2);
  });

  test('Saving… on an edit, Saved once the write lands', async () => {
    store.patch('weeks', 'w', {bw: '80'});
    expect(store.status).toBe('Saving…');
    t.runAll();
    r.writes[0].settle();
    await settled();
    expect(store.status).toBe('Saved');
  });

  test('Saved only when every write has landed', async () => {
    store.patch('weeks', 'a', {bw: '80'});
    store.patch('weeks', 'b', {bw: '81'});
    t.runAll();
    r.writes[0].settle();
    await settled();
    expect(store.status).toBe('Saving…');
    r.writes[1].settle();
    await settled();
    expect(store.status).toBe('Saved');
  });

  test('a server snapshot does not claim Synced while an edit is unsent', () => {
    store.patch('weeks', 'w', {bw: '80'});
    r.emit('weeks', []);
    expect(store.status).toBe('Saving…');
  });

  test('offline, the write is queued and says so', () => {
    online = false;
    store.patch('weeks', 'w', {bw: '80'});
    t.runAll();
    expect(store.status).toBe('Saved offline – syncs when online');
  });

  test('a failed write names the error code and is reported', async () => {
    store.patch('weeks', 'w', {bw: '80'});
    t.runAll();
    r.writes[0].settle({code: 'permission-denied'});
    await settled();
    expect(store.status).toBe('Not saved – permission-denied');
    expect(warnings).toHaveLength(1);
  });

  test('a listener error is shown', () => {
    r.fail('programs', 'unavailable');
    expect(store.status).toBe('Sync error – unavailable');
    expect(warnings).toHaveLength(1);
  });
});

describe('sign-out and switching users', () => {
  test('stop sends edits still waiting for their debounce, stops listening and clears the data', () => {
    const r = fakeRemote();
    store.start(r.remote);
    r.emit('programs', [{type: 'added', id: 'p', data: {name: 'P'}}]);
    store.patch('sessions', 's', {notes: 'last words'});
    store.stop();
    expect(r.writes.map(w => w.fragment)).toEqual([{notes: 'last words'}]);
    expect(t.pending()).toEqual([]);
    expect(r.listening()).toEqual([]);
    expect(store.data).toEqual({sessions: {}, weeks: {}, programs: {}, settings: {s: null, b: null, d: null}, profile: {}});
    expect(store.loaded).toBe(false);
  });

  test('starting for another user drops the first user\'s data and listeners', () => {
    const a = fakeRemote(), b = fakeRemote();
    store.start(a.remote);
    a.emit('weeks', [{type: 'added', id: 'w', data: {bw: '80'}}]);
    store.patch('weeks', 'w', {bw: '81'});
    store.start(b.remote);
    expect(a.writes.map(w => w.fragment)).toEqual([{bw: '81'}]);
    expect(a.stopped()).toBe(4);
    expect(store.data.weeks).toEqual({});
    store.patch('weeks', 'w', {bw: '90'});
    t.runAll();
    expect(b.writes.map(w => w.fragment)).toEqual([{bw: '90'}]);
  });

  test('the data object keeps its identity across sign-ins', () => {
    const before = store.data;
    store.start(fakeRemote().remote);
    store.stop();
    expect(store.data).toBe(before);
  });
});

test('oneRepMaxes keeps positive numbers and nulls the rest', () => {
  expect(oneRepMaxes({s: 142.5, b: '120', d: -5})).toEqual({s: 142.5, b: 120, d: null});
  expect(oneRepMaxes({})).toEqual({s: null, b: null, d: null});
});
