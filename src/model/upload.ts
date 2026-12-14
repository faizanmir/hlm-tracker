// A CSV upload in progress: what the lifter picked, the program it makes, and whether it can be saved.
// Nothing is written until Save.
import {csvToProgram, isoDate, overlapErrors, parseDate, programId, strictPlanErrors, validateProgram} from '../../program.js';
import type {BlockSpan, Plan} from '../../program.js';
import {nextFreeMonday} from './block';

export interface UploadDraft { fileName: string; text: string; name: string; start: string }

/** A new upload: named after the file, starting on the first free Monday after every existing block. */
export function newUpload(fileName: string, text: string, blocks: Pick<BlockSpan, 'start' | 'weeks'>[], today: Date): UploadDraft {
  return {fileName, text, name: fileName.replace(/\.csv$/i, '').replace(/[_-]+/g, ' '), start: isoDate(nextFreeMonday(blocks, today))};
}

export type UploadCheck =
  | {ok: false; errors: string[]}
  | {ok: true; id: string; program: Plan; replaces: boolean; errors: []}
  | {ok: false; id: string; program: Plan; replaces: boolean; errors: string[]};

/** The program an upload makes and every reason it can't be saved yet; replaces is true when its id already exists. */
export function checkUpload(u: UploadDraft, blocks: BlockSpan[], programIds: string[]): UploadCheck {
  const r = csvToProgram(u.text, u.name, u.start);
  if (r.errors.length || !r.program) return {ok: false, errors: r.errors};
  const id = programId(u.name, u.start);
  const errors = strictPlanErrors(r.program).concat(validateProgram(id, r.program), overlapErrors(id, r.program, blocks));
  const replaces = programIds.includes(id);
  return errors.length ? {ok: false, id, program: r.program, replaces, errors} : {ok: true, id, program: r.program, replaces, errors: []};
}

export interface UploadSummary { start: Date; end: Date; weeks: number; trainingDays: number; exercises: number; sets: number }

/** What the preview shows about a valid program. */
export function uploadSummary(p: Plan): UploadSummary {
  const days = Object.values(p.days), start = parseDate(p.start) as Date, end = new Date(start);
  end.setDate(end.getDate() + p.weeks * 7 - 1);
  return {start, end, weeks: p.weeks, trainingDays: days.filter(d => d.type === 'train').length,
    exercises: days.reduce((n, d) => n + (d.items || []).length, 0),
    sets: days.reduce((n, d) => n + (d.items || []).reduce((m, i) => m + i.sets.length, 0), 0)};
}
