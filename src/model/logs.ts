// Logged data: session and week documents, how they are keyed, and the rules for ticking sets.
import {isObj} from '../../program.js';
import type {LogKey} from '../../program.js';
import type {Block, BlockItem} from './block';
import {DAY_IDS} from './dates';

/** One logged set. Values are kept as typed; done is the tick. */
export type SetLog = Partial<Record<LogKey, string>> & {done?: boolean};
export interface Session {
  sets?: Record<string, Record<string, SetLog>>;
  warm?: Record<string, boolean>;
  extra?: Record<string, Record<string, string>>;
  notes?: string;
  done?: boolean;
  /** Bar speed and trap notes logged before plans had extra fields. */
  speed?: Record<string, string>;
  trap?: Record<string, string>;
}
export type WeekLog = Record<string, unknown>;

/** Read access to one block's logs. */
export interface Logs {
  session(w: number, d: number): Session | undefined;
  week(w: number): WeekLog | undefined;
}

export const sessionId = (block: Pick<Block, 'prefix'>, w: number, d: number) => block.prefix + 'w' + w + '-' + DAY_IDS[d];
export const weekId = (block: Pick<Block, 'prefix'>, w: number) => block.prefix + 'w' + w;

export function logsOf(block: Pick<Block, 'prefix'>, sessions: Record<string, Session>, weeks: Record<string, WeekLog>): Logs {
  return {session: (w, d) => sessions[sessionId(block, w, d)], week: w => weeks[weekId(block, w)]};
}

/** Deep-merges src into target, in place, and returns target. Only plain objects merge; anything else replaces. */
export function merge<T extends Record<string, unknown>>(target: T, src: Record<string, unknown>): T {
  const t = target as Record<string, unknown>;
  for (const k in src) {
    const v = src[k];
    if (isObj(v)) {
      if (!isObj(t[k])) t[k] = {};
      merge(t[k] as Record<string, unknown>, v);
    } else t[k] = v;
  }
  return target;
}

/** Original IDs of the HLM block's logs, before they were copied to hlm~ IDs. */
export const LEGACY_LOG = /^w\d+(-(mon|tue|wed|thu|fri|sat|sun))?$/;

/** A legacy log document in today's shape: bar speed and trap notes move from speed/trap into extra. */
export function legacyToStandard(col: 'sessions' | 'weeks', d: Record<string, unknown>): Record<string, unknown> {
  if (col !== 'sessions') return d;
  const x = Object.assign({}, d), extra: Record<string, Record<string, unknown>> = {};
  for (const f of ['speed', 'trap']) {
    const m = x[f];
    if (isObj(m)) {
      for (const [ex, v] of Object.entries(m)) (extra[ex] = extra[ex] || {})[f] = v;
      delete x[f];
    }
  }
  if (Object.keys(extra).length) x.extra = merge(extra, (x.extra || {}) as Record<string, unknown>);
  return x;
}

/** The fields of src that dst does not have, as a fragment for a merge write. */
export function missingIn(src: Record<string, unknown>, dst: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k in src) {
    const v = src[k], t = isObj(dst) ? dst[k] : undefined;
    if (isObj(v)) {
      const m = missingIn(v, t);
      if (Object.keys(m).length) out[k] = m;
    } else if (t === undefined) out[k] = v;
  }
  return out;
}

/**
 * An extra field (bar speed, notes…) of one exercise in a session. Bar speed and trap notes logged before plans had
 * extra fields sit at speed:{exerciseId} and trap:{exerciseId}; they are read from there until something new is saved.
 */
export function extraVal(s: Session | undefined, exId: string, fid: string): string {
  if (!s) return '';
  const v = ((s.extra || {})[exId] || {})[fid];
  if (v != null) return v;
  const legacy = fid === 'speed' ? s.speed : fid === 'trap' ? s.trap : undefined;
  return isObj(legacy) ? legacy[exId] || '' : '';
}

/**
 * The tick a set gets after one of its fields changes, or null for no change. A set ticks itself once every logged
 * field except RPE holds a value, and unticks when one of them is cleared. Clearing is the only untick trigger:
 * a set ticked by hand without kg (bodyweight work) must stay ticked while reps are typed.
 */
export function autoDone(s: Session, ex: Pick<BlockItem, 'id' | 'need'>, si: number | string, key: LogKey, value: string): boolean | null {
  if (!ex.need.includes(key)) return null;
  const cur: SetLog = ((s.sets || {})[ex.id] || {})[si] || {};
  const next: SetLog = Object.assign({}, cur, {[key]: value});
  if (value === '' && cur.done) return false;
  if (ex.need.every(k => next[k]) && !cur.done) return true;
  return null;
}
