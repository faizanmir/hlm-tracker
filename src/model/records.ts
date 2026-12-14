// Best sets: for each track (e.g. "Bench") and whole rep count, the heaviest ticked set across every block given.
// Picked from what was logged, never estimated. Blocks in different units are kept apart rather than converted.
import type {Block} from './block';
import {dateOf} from './dates';
import type {Logs} from './logs';

export interface BlockLogs {
  block: Block;
  logs: Logs;
}

export interface LiftRecord {
  track: string;
  reps: number;
  /** The load as logged, in units. */
  load: number;
  units: string;
  /** The day it was lifted. */
  date: Date;
  blockId: string;
  blockName: string;
  week: number;
  day: number;
  exId: string;
  /** The set's index within its exercise. */
  si: number;
}

/**
 * Every ticked set of the track with a numeric load and a whole number of reps, in the order they were lifted: by date,
 * then as the day lists them.
 */
export function trackSets(sources: BlockLogs[], track: string): LiftRecord[] {
  const out: LiftRecord[] = [];
  for (const {block, logs} of sources)
    for (let w = 1; w <= block.weeks; w++)
      for (let d = 0; d < 7; d++) {
        const day = block.day(w, d), s = logs.session(w, d);
        if (day.type !== 'train' || !s) continue;
        for (const ex of day.items) {
          if (ex.track !== track) continue;
          for (const [si, x] of Object.entries((s.sets || {})[ex.id] || {})) {
            if (!x || !x.done) continue;
            const load = Number(x.w), reps = Number(x.r);
            if (!x.w || !(load > 0) || !Number.isInteger(reps) || reps < 1) continue;
            out.push({track, reps, load, units: block.units, date: dateOf(block.start, w, d), blockId: block.id, blockName: block.name, week: w, day: d, exId: ex.id, si: Number(si)});
          }
        }
      }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * The best set per rep count and units, fewest reps first. A tie keeps the first time the load was lifted.
 */
export function liftRecords(sources: BlockLogs[], track: string): LiftRecord[] {
  const best = new Map<string, LiftRecord>();
  for (const x of trackSets(sources, track)) {
    const key = x.units + ':' + x.reps, cur = best.get(key);
    if (!cur || x.load > cur.load) best.set(key, x);
  }
  return [...best.values()].sort((a, b) => a.reps - b.reps || a.units.localeCompare(b.units));
}

/**
 * Each set that was a new best when it was lifted: heavier than every earlier set of the track at the same reps and
 * units. The first set ever at a rep count counts as a best.
 */
export function newBests(sources: BlockLogs[], track: string): LiftRecord[] {
  const best = new Map<string, number>(), out: LiftRecord[] = [];
  for (const x of trackSets(sources, track)) {
    const key = x.units + ':' + x.reps, cur = best.get(key);
    if (cur === undefined || x.load > cur) {
      best.set(key, x.load);
      out.push(x);
    }
  }
  return out;
}

/** Identifies one logged set, to look up whether it was a new best. */
export const setKey = (blockId: string, week: number, day: number, exId: string, si: number) => `${blockId}|${week}|${day}|${exId}|${si}`;

export interface Records {
  /** The plan's record tracks, in its order, with their best set per rep count. */
  tracks: {track: string; best: LiftRecord[]}[];
  /** Every set that was a new best when lifted, by setKey. */
  newBest: Map<string, LiftRecord>;
}

/** Records for the tracks a plan lists, from every block given. */
export function recordsFor(sources: BlockLogs[], tracks: string[]): Records {
  const newBest = new Map<string, LiftRecord>();
  for (const t of tracks) for (const x of newBests(sources, t)) newBest.set(setKey(x.blockId, x.week, x.day, x.exId, x.si), x);
  return {tracks: tracks.map(track => ({track, best: liftRecords(sources, track)})), newBest};
}
