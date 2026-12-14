// MCP tools over one user's tracker data. data is the interface in firestore.js (or a fake in tests).
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {HLM_SPAN, blockSpans, validateProgram, strictPlanErrors, isoDate, csvToProgram, programId, overlapErrors, CSV_TEMPLATE} from './program.js';

const DEFAULT_1RM = {s: 142.5, b: 120, d: 205};
const text = value => ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)}]});
const failure = message => ({isError: true, content: [{type: 'text', text: message}]});

// Logs of one block, at "{blockId}~w4-mon" and "{blockId}~w4". The prefix is removed.
// The HLM block's logs started at unprefixed IDs (w4-mon); the app copies them to hlm~ IDs and keeps the originals
// as a backup, so for HLM the copies are used once any exist.
function logsOf(blockId, docs, week) {
  const out = {};
  const legacy = blockId === HLM_SPAN.id && !Object.keys(docs).some(id => id.startsWith(blockId + '~'));
  for (const [id, value] of Object.entries(docs)) {
    let key;
    if (legacy) { if (id.includes('~')) continue; key = id; }
    else { if (!id.startsWith(blockId + '~')) continue; key = id.slice(blockId.length + 1); }
    if (week != null && key !== 'w' + week && !key.startsWith('w' + week + '-')) continue;
    out[key] = value;
  }
  return out;
}

const FORMAT = `A program is a version 2 plan. The tracker works nothing out: every load, rep, RPE, label, chart and comparison
comes from the plan as written. A JSON document:
{version: 2, name, start: "YYYY-MM-DD" (a Monday), weeks (1-52), units: "kg" | "lb", distanceUnit?: "km" | "mi" | "m",
 sections?: [{title, items: [text]}]   rules, warnings and notes shown on the Block tab,
 warmup?: [text],
 checkin?: [{id, label, type: "number" | "scale" | "text", unit?, min?, max?}]   the weekly check-in form,
 weekMeta?: {"1": {label, rule?: text shown on every day of the week, scheme?: short text}},
 views?: {charts?: [{title, metrics: [metric], range?: {min, max}}], compare?: [{label, metric}]},
 days: {"w1-mon": {type: "train" | "recovery" | "rest", title?, text? (recovery/rest), warmup?: [text] (replaces the plan warm-up that day),
   items?: [{id, name, note?, rpe?, track?: series name (exercises with the same track form one line on charts, e.g. "Bench"),
     singles?: true for heavy singles, fields?: subset of ["load","reps","time","distance","rpe"] (default load, reps, rpe),
     extra?: [{id, label, type: "text" | "choice", options?: [text]}]   per-exercise notes, e.g. bar speed,
     sets: [{load?, reps?, time?, distance?, rpe?, opt?: true for optional sets}]}]}}}
load is the final weight in units (102.5) or text ("RPE 8", "Light"). Percentages are not accepted: work them out before saving.
reps is a number or text ("8-10", "30s"); time is seconds or text; distance a number in distanceUnit or text; rpe a number or text.
metric: "sets" | "volume" | "distance" | "time" (weekly totals, drawn as bars, alone in their chart) | "top:<track>" (heaviest
ticked set of that track) | "checkin:<id>" (a check-in field). top and checkin metrics are lines and can share a chart.
A plan without views shows no charts and no comparisons.
Day keys are w{week}-{mon|tue|wed|thu|fri|sat|sun}. Days not listed are rest days.
Exercise ids are lowercase letters, digits and dashes, unique within a day.
Logged sets are matched to exercises by id: when editing a block that already has logs, keep the ids of exercises that were logged.
Blocks may not overlap in dates. The HLM block has id "hlm"; it can be edited but not deleted.
No longer accepted: version 1 programs, refs, rounding, rpeTable, estimate, and weekMeta ph, n, deload and test.

CSV is also accepted (save_program with csv, name and start): one row per exercise per day; rows for the same exercise on the
same day add sets. load must be a final number or text. track names the series a lift is charted under. A CSV plan gets the
classic weekly check-in (bodyweight, sleep, appetite, motivation, notes), bar speed and trap notes on tracked lifts, and charts
and comparisons for sets, volume, each track and the check-in.
Template:
${CSV_TEMPLATE}`;

export function createMcpServer({uid, data, now}) {
  const server = new McpServer({name: 'hlm-tracker', version: '1.0.0'});

  server.registerTool('list_blocks', {
    title: 'List training blocks',
    description: 'Lists every training block in the HLM tracker in date order (the built-in HLM block first, then uploaded programs), '
      + 'any uploaded program that fails validation with its errors, and the 1RM inputs (kg) that percentage loads are calculated from.',
    annotations: {readOnlyHint: true},
  }, async () => {
    const [programs, settings] = await Promise.all([data.programs(uid), data.settings(uid)]);
    const blocks = blockSpans(programs).map(b => {
      const end = new Date(b.start); end.setDate(end.getDate() + b.weeks * 7 - 1);
      return {id: b.id, name: b.name, start: isoDate(b.start), end: isoDate(end), weeks: b.weeks, builtIn: b.id === HLM_SPAN.id};
    });
    const invalid = Object.entries(programs).map(([id, p]) => ({id, name: p?.name, errors: validateProgram(id, p)})).filter(x => x.errors.length);
    const orm = {...DEFAULT_1RM, ...(settings || {})};
    return text({blocks, invalid, oneRepMaxKg: {squat: orm.s, bench: orm.b, deadlift: orm.d}});
  });

  server.registerTool('get_program', {
    title: 'Get a program',
    description: 'Returns one uploaded program document by id (from list_blocks). The built-in HLM block ("hlm") has no document: '
      + 'its loads are calculated inside the app.',
    inputSchema: {id: z.string().describe('Program id from list_blocks')},
    annotations: {readOnlyHint: true},
  }, async ({id}) => {
    const programs = await data.programs(uid);
    if (id === HLM_SPAN.id && !programs[id]) return failure('The HLM block has no editable copy yet. Open the tracker app once while online; it creates the copy, then try again.');
    if (!programs[id]) return failure(`No program with id "${id}". Call list_blocks to see the ids.`);
    return text({id, ...programs[id]});
  });

  server.registerTool('get_logs', {
    title: 'Get training logs',
    description: 'Returns what was logged for one block: per-session documents keyed like "w4-mon" '
      + '(sets: {exerciseId: {setIndex: {w: load, r: reps, rpe, time, dist, done}}}, extra: {exerciseId: {fieldId: value}}, notes, done; '
      + 'older HLM sessions keep bar speed and trap notes at speed and trap) '
      + 'and per-week documents keyed like "w4" (bw: bodyweight kg, sleep/appetite/motivation 1-5, note). Optionally one week only.',
    inputSchema: {
      block_id: z.string().describe('Block id from list_blocks, e.g. "hlm"'),
      week: z.number().int().min(1).max(52).optional().describe('Only this week'),
    },
    annotations: {readOnlyHint: true},
  }, async ({block_id, week}) => {
    const programs = await data.programs(uid);
    if (block_id !== HLM_SPAN.id && !programs[block_id]) return failure(`No block with id "${block_id}". Call list_blocks to see the ids.`);
    const [sessions, weeks] = await Promise.all([data.sessions(uid), data.weeks(uid)]);
    return text({block_id, week: week ?? null, sessions: logsOf(block_id, sessions, week), weeks: logsOf(block_id, weeks, week)});
  });

  server.registerTool('program_format', {
    title: 'Program format',
    description: 'Explains the program document format, the CSV format and the rules save_program checks. Read this before writing a program.',
    annotations: {readOnlyHint: true},
  }, async () => text(FORMAT));

  server.registerTool('save_program', {
    title: 'Save a program',
    description: 'Creates or replaces a training block in the tracker. Give either program (a JSON document, see program_format) with id, '
      + 'or csv with name and start. The program is validated and checked for date overlap with other blocks; nothing is saved if there are errors. '
      + 'A replaced program is kept in its version history and can be restored. To edit the current HLM block use id "hlm".',
    inputSchema: {
      id: z.string().optional().describe('Program id. Required with program. For CSV it is made from name and start.'),
      program: z.record(z.string(), z.any()).optional().describe('Program document'),
      csv: z.string().optional().describe('Program as CSV text'),
      name: z.string().optional().describe('Program name (CSV only)'),
      start: z.string().optional().describe('Start date YYYY-MM-DD, a Monday (CSV only)'),
    },
    annotations: {destructiveHint: true},
  }, async ({id, program, csv, name, start}) => {
    if (!!program === !!csv) return failure('Give exactly one of program or csv.');
    let doc = program;
    if (csv != null) {
      if (!name || !start) return failure('CSV needs name and start.');
      const r = csvToProgram(csv, name, start);
      if (r.errors.length) return failure('Not saved. CSV problems:\n' + r.errors.join('\n'));
      doc = r.program;
      id = id || programId(name, start);
    }
    if (!id) return failure('Give the program id.');
    const outdated = strictPlanErrors(doc);
    if (outdated.length) return failure('Not saved. Problems:\n' + outdated.join('\n'));
    const programs = await data.programs(uid);
    const problems = validateProgram(id, doc).concat(validateProgram(id, doc).length ? [] : overlapErrors(id, doc, blockSpans(programs)));
    if (problems.length) return failure('Not saved. Problems:\n' + problems.join('\n'));
    const r = await data.saveProgram(uid, id, doc, now());
    return text({saved: id, replaced: r.replaced, previousVersion: r.versionId,
      note: r.replaced ? 'The previous version is kept; restore_program_version can bring it back.' : 'New block saved. It appears in the app\'s block picker.'});
  });

  server.registerTool('delete_program', {
    title: 'Delete a program',
    description: 'Deletes an uploaded program. Its logs stay in the tracker and the program is kept in version history. The HLM block cannot be deleted.',
    inputSchema: {id: z.string().describe('Program id from list_blocks')},
    annotations: {destructiveHint: true},
  }, async ({id}) => {
    if (id === HLM_SPAN.id) return failure('The HLM block cannot be deleted. Use save_program with id "hlm" to change it.');
    const r = await data.deleteProgram(uid, id, now());
    if (!r.existed) return failure(`No program with id "${id}".`);
    return text({deleted: id, savedVersion: r.versionId});
  });

  server.registerTool('list_program_versions', {
    title: 'List program versions',
    description: 'Lists earlier versions of a program (kept whenever save_program replaced it or delete_program removed it), newest first.',
    inputSchema: {id: z.string().describe('Program id')},
    annotations: {readOnlyHint: true},
  }, async ({id}) => text(await data.versions(uid, id)));

  server.registerTool('restore_program_version', {
    title: 'Restore a program version',
    description: 'Puts an earlier version back as the current program. The version it replaces is itself kept in history.',
    inputSchema: {version_id: z.string().describe('versionId from list_program_versions')},
    annotations: {destructiveHint: true},
  }, async ({version_id}) => {
    const v = await data.version(uid, version_id);
    if (!v) return failure(`No version "${version_id}".`);
    const outdated = strictPlanErrors(v.program);
    if (outdated.length) return failure('Not restored. This version uses the old format, which the tracker no longer reads:\n' + outdated.join('\n')
      + '\nTo bring it back, write it with final numbers and save it with save_program.');
    const programs = await data.programs(uid);
    const problems = validateProgram(v.programId, v.program).concat(overlapErrors(v.programId, v.program, blockSpans(programs)));
    if (problems.length) return failure('Not restored. Problems:\n' + problems.join('\n'));
    const r = await data.saveProgram(uid, v.programId, v.program, now());
    return text({restored: v.programId, fromVersion: version_id, previousVersion: r.versionId});
  });

  return server;
}
