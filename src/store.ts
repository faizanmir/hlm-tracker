// The signed-in user's synced data: one live listener per collection, and edits written back as merge fragments.
//
// Edits apply locally at once. Each document's edits are debounced (500 ms) and written with only the changed fields,
// so two devices editing different sets of the same day don't overwrite each other. While a document has an unsent
// edit, snapshots of it are ignored, so a slow round-trip never undoes typing.
import type {OneRepMaxes, Profile} from '../program.js';
import {merge} from './model/logs';

export type Collection = 'sessions' | 'weeks' | 'settings' | 'programs';
export const COLLECTIONS: readonly Collection[] = ['sessions', 'weeks', 'settings', 'programs'];

export interface DocChange { type: 'added' | 'modified' | 'removed'; id: string; data: Record<string, unknown> }

/** Firestore, for one signed-in user. */
export interface Remote {
  /** Merge-writes fragment into users/{uid}/{col}/{id}, adding updatedAt. */
  write(col: Collection, id: string, fragment: Record<string, unknown>): Promise<void>;
  /** Live changes to users/{uid}/{col}. Returns a function that stops listening. */
  listen(col: Collection, onChanges: (changes: DocChange[], fromCache: boolean) => void, onError: (e: {code?: string}) => void): () => void;
}
export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}
export interface StoreDeps {
  timers: Timers;
  isOnline: () => boolean;
  warn?: (...args: unknown[]) => void;
}

export interface StoreData {
  sessions: Record<string, Record<string, unknown>>;
  weeks: Record<string, Record<string, unknown>>;
  programs: Record<string, Record<string, unknown>>;
  /** settings/main: the 1RM inputs for version 1 programs. */
  settings: OneRepMaxes;
  /** settings/migration: {hlmLogs: true} once the HLM logs are copied to hlm~ IDs. */
  migration: Record<string, unknown>;
  /** settings/profile: the lifter's profile. */
  profile: Profile;
}

export const DEBOUNCE_MS = 500;

/** 1RM inputs from a settings/main document. One not set (or not positive) is null. */
export function oneRepMaxes(d: Record<string, unknown>): OneRepMaxes {
  const v = (x: unknown) => (+(x as number) > 0 ? +(x as number) : null);
  return {s: v(d.s), b: v(d.b), d: v(d.d)};
}

const emptyData = (): StoreData => ({sessions: {}, weeks: {}, programs: {}, settings: oneRepMaxes({}), migration: {}, profile: {}});
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** A document as the app keeps it: without updatedAt, and with Firestore values reduced to JSON. */
const clean = (d: Record<string, unknown>) => {
  const x = Object.assign({}, d);
  delete x.updatedAt;
  return copy(x);
};

export function createStore({timers, isOnline, warn = () => {}}: StoreDeps) {
  /** Read by the views. Its fields are replaced on sign-in and sign-out; the object itself stays the same. */
  const data = emptyData();
  const pending: Record<string, Record<string, unknown>> = {};
  const debounce: Record<string, unknown> = {};
  const loaded = new Set<Collection>();
  const changeListeners = new Set<() => void>();
  const statusListeners = new Set<(text: string) => void>();
  let remote: Remote | null = null;
  let stopListening: (() => void)[] = [];
  let inflight = 0;
  let status = '';

  const setStatus = (text: string) => {
    status = text;
    statusListeners.forEach(l => l(text));
  };
  const idle = () => !inflight && !Object.keys(pending).length;

  function reset() {
    Object.assign(data, emptyData());
    loaded.clear();
  }

  function flush(key: string) {
    const target = remote;
    delete debounce[key];
    const frag = pending[key];
    delete pending[key];
    if (!frag || !target) return;
    const [col, id] = key.split('/') as [Collection, string];
    inflight++;
    if (!isOnline()) setStatus('Saved offline – syncs when online');
    target.write(col, id, frag).then(
      () => { inflight--; if (idle()) setStatus('Saved'); },
      (e: {code?: string}) => { inflight--; setStatus('Not saved – ' + (e.code || 'error')); warn(e); });
  }

  function applyChanges(col: Collection, changes: DocChange[], fromCache: boolean) {
    for (const ch of changes) {
      if (pending[col + '/' + ch.id]) continue;
      if (ch.type === 'removed') {
        if (col !== 'settings') delete data[col][ch.id];
        continue;
      }
      const d = clean(ch.data);
      if (col === 'settings') {
        if (ch.id === 'main') data.settings = oneRepMaxes(d);
        else if (ch.id === 'migration') data.migration = d;
        else if (ch.id === 'profile') data.profile = d as Profile;
      } else data[col][ch.id] = d;
    }
    if (!fromCache && idle()) setStatus('Synced');
    loaded.add(col);
    changeListeners.forEach(l => l());
  }

  function stop() {
    for (const key of Object.keys(debounce)) {
      timers.clear(debounce[key]);
      flush(key);
    }
    stopListening.forEach(s => s());
    stopListening = [];
    remote = null;
    reset();
  }

  function start(next: Remote) {
    stop();
    remote = next;
    setStatus('Syncing…');
    stopListening = COLLECTIONS.map(col => next.listen(col, (changes, fromCache) => applyChanges(col, changes, fromCache),
      e => { setStatus('Sync error – ' + (e.code || 'reload')); warn(e); }));
  }

  return {
    data,
    get status() { return status; },
    /** True once every collection has delivered its first snapshot since sign-in. */
    get loaded() { return loaded.size === COLLECTIONS.length; },

    /** Starts syncing a signed-in user's data, replacing whatever was loaded. */
    start,
    /** Sends any edit still waiting for its debounce, stops listening and clears the data. */
    stop,

    /** Applies a fragment locally and queues a merge-write of only that fragment. Signed out, it stays local. */
    patch(col: Collection, id: string, fragment: Record<string, unknown>) {
      const target = col !== 'settings' ? (data[col][id] = data[col][id] || {})
        : id === 'profile' ? (data.profile as Record<string, unknown>)
          : id === 'migration' ? data.migration
            : (data.settings as unknown as Record<string, unknown>);
      merge(target, copy(fragment));
      if (!remote) return;
      const key = col + '/' + id;
      pending[key] = merge(pending[key] || {}, copy(fragment));
      setStatus('Saving…');
      timers.clear(debounce[key]);
      debounce[key] = timers.set(() => flush(key), DEBOUNCE_MS);
    },

    /** Calls listener after each snapshot has been applied. Returns a function that removes it. */
    subscribe(listener: () => void) {
      changeListeners.add(listener);
      return () => { changeListeners.delete(listener); };
    },

    /** Calls listener with each new sync status line. Returns a function that removes it. */
    onStatus(listener: (text: string) => void) {
      statusListeners.add(listener);
      return () => { statusListeners.delete(listener); };
    },
  };
}

export type Store = ReturnType<typeof createStore>;
