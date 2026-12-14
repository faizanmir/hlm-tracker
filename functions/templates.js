// Reads the plan templates (templates/*.json, copied next to this file at deploy and before tests).
// A template that does not pass templateErrors is left out and reported, so one bad file cannot take the server down.
import {readdirSync, readFileSync} from 'node:fs';
import {templateErrors} from './program.js';

export function loadTemplates(dir) {
  const templates = [], problems = [];
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    let t;
    try { t = JSON.parse(readFileSync(new URL(file, dir), 'utf8')); }
    catch (e) { problems.push(`${file}: not valid JSON: ${e.message}`); continue; }
    const errors = templateErrors(t);
    if (errors.length) problems.push(`${file}: ${errors.join('; ')}`);
    else templates.push(t);
  }
  return {templates, problems};
}
