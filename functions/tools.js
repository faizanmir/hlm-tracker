// MCP tools over one user's tracker data. data is the interface in firestore.js (or a fake in tests).
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {HLM_SPAN, blockSpans, validateProgram, isoDate} from './program.js';

const DEFAULT_1RM = {s: 142.5, b: 120, d: 205};
const text = value => ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)}]});
const failure = message => ({isError: true, content: [{type: 'text', text: message}]});

// Logs of one block: HLM uses unprefixed IDs (w4-mon), other blocks use "{programId}~w4-mon". The prefix is removed.
function logsOf(blockId, docs, week) {
  const out = {};
  for (const [id, value] of Object.entries(docs)) {
    let key;
    if (blockId === HLM_SPAN.id) { if (id.includes('~')) continue; key = id; }
    else { if (!id.startsWith(blockId + '~')) continue; key = id.slice(blockId.length + 1); }
    if (week != null && key !== 'w' + week && !key.startsWith('w' + week + '-')) continue;
    out[key] = value;
  }
  return out;
}

export function createMcpServer({uid, data}) {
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
    if (id === HLM_SPAN.id) return text({id, builtIn: true, note: 'The HLM block is built into the app. Its loads come from the 1RM inputs and cannot be read or changed here. Use get_logs to see what was lifted.'});
    const programs = await data.programs(uid);
    if (!programs[id]) return failure(`No program with id "${id}". Call list_blocks to see the ids.`);
    return text({id, ...programs[id]});
  });

  server.registerTool('get_logs', {
    title: 'Get training logs',
    description: 'Returns what was logged for one block: per-session documents keyed like "w4-mon" '
      + '(sets: {exerciseId: {setIndex: {w: kg, r: reps, rpe, done}}}, speed, trap, notes, done) '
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

  return server;
}
