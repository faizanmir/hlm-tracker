// A CSV upload in progress: what the lifter picked, the program it makes, and whether it can be saved.
// Nothing is written until Save.
import {csvToProgram, isoDate, overlapErrors, parseDate, programId, validateProgram} from '../../program.js';
import type {BlockSpan, ProgramV1} from '../../program.js';
import {nextFreeMonday} from './block';

export interface UploadDraft { fileName: string; text: string; name: string; start: string }

/** A new upload: named after the file, starting on the first free Monday after every existing block. */
export function newUpload(fileName: string, text: string, blocks: Pick<BlockSpan, 'start' | 'weeks'>[], today: Date): UploadDraft {
  return {fileName, text, name: fileName.replace(/\.csv$/i, '').replace(/[_-]+/g, ' '), start: isoDate(nextFreeMonday(blocks, today))};
}

export type UploadCheck =
  | {ok: false; errors: string[]}
  | {ok: true; id: string; program: ProgramV1; replaces: boolean; errors: []}
  | {ok: false; id: string; program: ProgramV1; replaces: boolean; errors: string[]};

/** The program an upload makes and every reason it can't be saved yet; replaces is true when its id already exists. */
export function checkUpload(u: UploadDraft, blocks: BlockSpan[], programIds: string[]): UploadCheck {
  const r = csvToProgram(u.text, u.name, u.start);
  if (r.errors.length) return {ok: false, errors: r.errors};
  const id = programId(u.name, u.start);
  const errors = validateProgram(id, r.program).concat(overlapErrors(id, r.program as {start: string; weeks: number}, blocks));
  const replaces = programIds.includes(id);
  return errors.length ? {ok: false, id, program: r.program, replaces, errors} : {ok: true, id, program: r.program, replaces, errors: []};
}

export interface UploadSummary { start: Date; end: Date; weeks: number; trainingDays: number; exercises: number; sets: number }

type V1Day = {type: string; items?: {sets: unknown[]}[]};
/** What the preview shows about a valid program. */
export function uploadSummary(program: ProgramV1): UploadSummary {
  const p = program as {start: string; weeks: number; days: Record<string, V1Day>};
  const days = Object.values(p.days), start = parseDate(p.start) as Date, end = new Date(start);
  end.setDate(end.getDate() + p.weeks * 7 - 1);
  return {start, end, weeks: p.weeks, trainingDays: days.filter(d => d.type === 'train').length,
    exercises: days.reduce((n, d) => n + (d.items || []).length, 0),
    sets: days.reduce((n, d) => n + (d.items || []).reduce((m, i) => m + i.sets.length, 0), 0)};
}
