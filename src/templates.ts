// The plan templates in templates/, as the app lists them: their plans stay with Claude, which fills in the loads.
import type {Template} from '../program.js';

export type TemplateInfo = Pick<Template, 'id' | 'title' | 'summary' | 'weeks' | 'needs'>;

// Only these fields are imported (JSON keys are named exports), so the plans themselves stay out of the app bundle.
const ids = import.meta.glob<string>('../templates/*.json', {eager: true, import: 'id'});
const titles = import.meta.glob<string>('../templates/*.json', {eager: true, import: 'title'});
const summaries = import.meta.glob<string>('../templates/*.json', {eager: true, import: 'summary'});
const weeks = import.meta.glob<number>('../templates/*.json', {eager: true, import: 'weeks'});
const needs = import.meta.glob<TemplateInfo['needs']>('../templates/*.json', {eager: true, import: 'needs'});

export const TEMPLATES: TemplateInfo[] = Object.keys(ids)
  .map(f => ({id: ids[f], title: titles[f], summary: summaries[f], weeks: weeks[f], needs: needs[f]}))
  .sort((a, b) => a.weeks - b.weeks || a.id.localeCompare(b.id));
