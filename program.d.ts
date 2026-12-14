// Types for program.js, which stays plain JavaScript because the MCP server (functions/) imports it too.
// Keep in step with program.js: TypeScript reads this file instead of program.js.

export type Phase = 'vol' | 'int' | 'del' | 'test';
export type SetField = 'load' | 'reps' | 'time' | 'distance' | 'rpe';
export type LogKey = 'w' | 'r' | 'rpe' | 'time' | 'dist';

export interface PercentLoad { pct: number; of: string; plus?: number }
/** A number in the plan's units, a percentage of a reference value, or text such as "RPE 8". */
export type Load = number | string | PercentLoad;

export interface PlanSet {
  load?: Load;
  reps?: number | string;
  time?: number | string;
  distance?: number | string;
  rpe?: number | string;
  opt?: boolean;
}
export interface ExtraField { id: string; label: string; type: 'text' | 'choice'; options?: string[] }
export interface PlanItem {
  id: string;
  name: string;
  note?: string;
  rpe?: string;
  track?: string;
  singles?: boolean;
  estimate?: string;
  fields?: SetField[];
  extra?: ExtraField[];
  sets: PlanSet[];
}
export interface PlanDay {
  type: 'train' | 'recovery' | 'rest';
  title?: string;
  text?: string;
  warmup?: string[];
  items?: PlanItem[];
}
export interface CheckinField {
  id: string;
  label: string;
  type: 'number' | 'scale' | 'text';
  unit?: string;
  min?: number;
  max?: number;
}
export interface WeekMeta {
  label?: string;
  ph?: Phase;
  n?: number;
  deload?: boolean;
  test?: boolean;
  rule?: string;
  scheme?: string;
}
export interface Ref { name: string; value: number | null }
export interface RpeRow { rpe: number; pct: number }
/** A version 2 plan, as documented above validatePlanV2() in program.js. */
export interface Plan {
  version: 2;
  name: string;
  start: string;
  weeks: number;
  units: 'kg' | 'lb';
  rounding?: number;
  distanceUnit?: 'km' | 'mi' | 'm';
  refs?: Record<string, Ref>;
  rpeTable?: RpeRow[];
  sections?: { title: string; items: string[] }[];
  warmup?: string[];
  checkin?: CheckinField[];
  weekMeta?: Record<string, WeekMeta>;
  views?: PlanViews;
  days: Record<string, PlanDay>;
}
/** "sets" | "volume" | "distance" | "time" | "top:<track>" | "checkin:<id>" */
export type Metric = string;
export interface PlanViews {
  charts?: { title: string; metrics: Metric[]; range?: { min: number; max: number } }[];
  compare?: { label: string; metric: Metric }[];
}
/** A version 1 program: loads as kg, text or a percent of one of the three 1RM inputs. */
export type ProgramV1 = Record<string, unknown>;
/** 1RM inputs for version 1 programs; null when not set. */
export interface OneRepMaxes { s: number | null; b: number | null; d: number | null }
export interface BlockSpan { id: string; name: string; start: Date; weeks: number }

export const HLM_SPAN: { id: string; name: string; start: string; weeks: number };
export const MON: string[];
export function dstr(x: Date): string;
export const LIFTS: string[];
export function isObj(v: unknown): v is Record<string, unknown>;
export const PROGRAM_ID: RegExp;
export const DAYKEY: RegExp;
export const PHASES: Phase[];
export function parseDate(v: string | null | undefined): Date | null;
export function loadError(l: unknown): string | null;
export function validateProgram(id: string, p: unknown): string[];
export function parseCSV(text: string): string[][];
export const CSV_DAYS: Record<string, string>;
export function slug(t: string): string;
export function parseLoad(v: string): number | string;
export function parseReps(v: string): number | string;
/** A version 2 plan from CSV text; program is missing when the file has no rows or misses columns. */
export function csvToProgram(text: string, name: string, start: string): { program?: Plan; errors: string[] };
/** Reasons a plan can't be saved beyond validateProgram: version 1, refs, rounding, rpeTable, phases, estimate, percent loads. */
export function strictPlanErrors(p: unknown): string[];
export function programId(name: string, start: string): string;
export function overlapErrors(id: string, p: { start: string; weeks: number }, list: BlockSpan[]): string[];
export function isoDate(d: Date): string;
export const CSV_TEMPLATE: string;
export const SET_FIELDS: SetField[];
export const TOTAL_METRICS: string[];
export const DEFAULT_FIELDS: SetField[];
export const REF_ID: RegExp;
export function roundTo(x: number, step: number): number;
export const LOG_KEY: Record<SetField, LogKey>;
export function estimateMax(load: number, rpe: number, plan: Pick<Plan, 'rounding' | 'rpeTable'>): number | null;
/** A set's load as a number or text, null when it depends on a reference value that is not set yet, undefined when absent. */
export function resolveLoad(load: Load | undefined, plan: Pick<Plan, 'refs' | 'rounding'>): number | string | null | undefined;
export function validatePlanV2(id: string, p: unknown): string[];
export const CLASSIC_CHECKIN: CheckinField[];
export const CLASSIC_EXTRA: ExtraField[];
export const CLASSIC_RPE: RpeRow[];
export function upgradeV1(p: ProgramV1, orm: OneRepMaxes): Plan;
export function blockSpans(programs: Record<string, unknown>): BlockSpan[];
