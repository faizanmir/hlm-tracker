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
  /** Daily readiness answers by field id. */
  ready?: Record<string, string | number | null>;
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

/** An extra field (bar speed, notes…) of one exercise in a session, '' when not logged. */
export function extraVal(s: Session | undefined, exId: string, fid: string): string {
  return ((s?.extra || {})[exId] || {})[fid] ?? '';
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
