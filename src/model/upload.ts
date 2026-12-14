// A JSON plan upload in progress: what the lifter picked, the plan it holds, and whether it can be saved.
// Nothing is written until Save.
import {isObj, isoDate, overlapErrors, parseDate, parsePlanJSON, programId, strictPlanErrors, validateProgram} from '../../program.js';
import type {BlockSpan, Plan} from '../../program.js';
import {nextFreeMonday} from './block';

export interface UploadDraft { fileName: string; text: string; name: string; start: string }

/**
 * A new upload. Name and start come from the plan in the file and can be changed before saving; without them the name
 * comes from the file name and the start is the first free Monday after every existing block.
 */
export function newUpload(fileName: string, text: string, blocks: Pick<BlockSpan, 'start' | 'weeks'>[], today: Date): UploadDraft {
  const p: Partial<Plan> = parsePlanJSON(text).program ?? {};
  const name = typeof p.name === 'string' && p.name.trim() ? p.name : fileName.replace(/\.json$/i, '').replace(/[_-]+/g, ' ');
  const start = typeof p.start === 'string' && parseDate(p.start) ? p.start : isoDate(nextFreeMonday(blocks, today));
  return {fileName, text, name, start};
}

export type UploadCheck =
  | {ok: false; errors: string[]}
  | {ok: true; id: string; program: Plan; replaces: boolean; errors: []}
  | {ok: false; id: string; program: Plan; replaces: boolean; errors: string[]};

/** The plan an upload makes, with the name and start as edited, and every reason it can't be saved yet. */
export function checkUpload(u: UploadDraft, blocks: BlockSpan[], programIds: string[]): UploadCheck {
  const r = parsePlanJSON(u.text);
  if (r.errors.length || !isObj(r.program)) return {ok: false, errors: r.errors};
  // lastChange records a save through MCP: an uploaded file never carries one over.
  const program = {...r.program, name: u.name.trim(), start: u.start} as Plan;
  delete program.lastChange;
  const id = programId(u.name, u.start);
  const errors = strictPlanErrors(program).concat(validateProgram(id, program), overlapErrors(id, program, blocks));
  const replaces = programIds.includes(id);
  return errors.length ? {ok: false, id, program, replaces, errors} : {ok: true, id, program, replaces, errors: []};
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
