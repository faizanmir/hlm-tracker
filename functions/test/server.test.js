// End-to-end: OAuth discovery, registration, sign-in, token exchange and refresh, then MCP tool calls,
// against a local HTTP server with an in-memory store, a controllable clock and a fake Google sign-in.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {createOAuth} from '../oauth.js';
import {createHandler} from '../app.js';
import {createMcpServer} from '../tools.js';

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'a-long-random-pkce-verifier-0123456789-abcdefghijklmnop';
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

function memoryStore() {
  const m = new Map();
  const k = (kind, id) => kind + '/' + id;
  return {
    async get(kind, id) { return m.has(k(kind, id)) ? structuredClone(m.get(k(kind, id))) : null; },
    async put(kind, id, v) { m.set(k(kind, id), structuredClone(v)); },
    async take(kind, id) { const v = m.get(k(kind, id)) ?? null; m.delete(k(kind, id)); return v; },
  };
}

const PROGRAM = {name: 'Next block', start: '2026-12-21', weeks: 2,
  days: {'w1-mon': {type: 'train', items: [{id: 'bench', name: 'Bench Press', lift: 'bench', main: true, sets: [{load: {pct: 0.75, of: 'bench'}, reps: 5}]}]}}};
const fakeData = {
  programs: async () => ({'next-block-20261221': PROGRAM, broken: {name: 'Broken', start: '2026-12-22', weeks: 1, days: {}}}),
  sessions: async () => ({'w1-mon': {sets: {'bench-top': {0: {w: '105', r: '4', done: true}}}}, 'w2-mon': {notes: 'ok'},
    'next-block-20261221~w1-mon': {sets: {bench: {0: {w: '90', r: '5', done: true}}}}}),
  weeks: async () => ({w1: {bw: '106.5'}, 'next-block-20261221~w1': {bw: '105'}}),
  settings: async () => ({s: 150, b: 120, d: 205}),
};

let server, base, clock = Date.UTC(2026, 11, 14), counter = 0;
before(async () => {
  const oauth = createOAuth({
    store: memoryStore(), now: () => clock, randomToken: () => 'tok' + (++counter) + '-' + Math.random().toString(36).slice(2),
    verifyIdToken: async t => { if (t === 'owner-id-token') return {uid: 'owner'}; if (t === 'other-id-token') return {uid: 'someone-else'}; throw new Error('bad'); },
    ownerUid: 'owner', firebaseConfig: {apiKey: 'k'},
  });
  const handler = createHandler({oauth, makeMcpServer: uid => createMcpServer({uid, data: fakeData}), baseUrl: () => base});
  server = http.createServer(async (req, res) => {
    // Express-like request/response surface, as Cloud Functions provides.
    const url = new URL(req.url, 'http://x');
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    const type = req.headers['content-type'] || '';
    req.body = !raw ? undefined : type.includes('json') ? JSON.parse(raw) : type.includes('urlencoded') ? Object.fromEntries(new URLSearchParams(raw)) : raw;
    req.path = url.pathname; req.query = Object.fromEntries(url.searchParams); req.get = h => req.headers[h.toLowerCase()];
    res.status = c => { res.statusCode = c; return res; };
    res.set = (h, v) => { res.setHeader(h, v); return res; };
    res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    res.send = s => res.end(s);
    await handler(req, res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const get = (path, opts) => fetch(base + path, {redirect: 'manual', ...opts});
const postJSON = (path, body) => get(path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
const postForm = (path, body) => get(path, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(body).toString()});

async function registerClient() {
  const r = await postJSON('/register', {redirect_uris: [CALLBACK], client_name: 'Claude'});
  assert.equal(r.status, 201);
  return (await r.json()).client_id;
}
async function signIn(clientId, idToken = 'owner-id-token') {
  const q = new URLSearchParams({response_type: 'code', client_id: clientId, redirect_uri: CALLBACK, code_challenge: CHALLENGE,
    code_challenge_method: 'S256', state: 'st-1', resource: base + '/mcp', scope: 'programs'});
  const page = await get('/authorize?' + q);
  assert.equal(page.status, 200);
  const rid = JSON.parse(/const RID=("[^"]+")/.exec(await page.text())[1]);
  return postJSON('/authorize/complete', {rid, idToken});
}
async function codeFor(clientId) {
  const r = await signIn(clientId);
  assert.equal(r.status, 200);
  return new URL((await r.json()).redirect).searchParams.get('code');
}
const exchange = (clientId, code, verifier = VERIFIER) => postForm('/token', {grant_type: 'authorization_code', code, client_id: clientId,
  redirect_uri: CALLBACK, code_verifier: verifier, resource: base + '/mcp'});
async function mcpClient(token) {
  const client = new Client({name: 'test', version: '1.0.0'});
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {requestInit: {headers: {Authorization: 'Bearer ' + token}}}));
  return client;
}
const call = async (client, name, args = {}) => { const r = await client.callTool({name, arguments: args}); return {isError: !!r.isError, body: r.content[0].text}; };

test('discovery documents point at this server', async () => {
  const prm = await (await get('/.well-known/oauth-protected-resource')).json();
  assert.deepEqual(prm.authorization_servers, [base]);
  assert.equal(prm.resource, base + '/mcp');
  const as = await (await get('/.well-known/oauth-authorization-server')).json();
  assert.equal(as.token_endpoint, base + '/token');
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
});

test('mcp without a token answers 401 with the resource metadata URL', async () => {
  const r = await postJSON('/mcp', {jsonrpc: '2.0', id: 1, method: 'tools/list'});
  assert.equal(r.status, 401);
  assert.match(r.headers.get('www-authenticate'), new RegExp(`resource_metadata="${base}/.well-known/oauth-protected-resource"`));
});

test('registration accepts only Claude callback URLs', async () => {
  assert.equal((await postJSON('/register', {redirect_uris: ['https://evil.example/cb']})).status, 400);
  assert.equal((await postJSON('/register', {})).status, 400);
  assert.ok(await registerClient());
});

test('authorize rejects unknown clients and requires PKCE', async () => {
  assert.equal((await get('/authorize?client_id=nope&redirect_uri=' + encodeURIComponent(CALLBACK))).status, 400);
  const id = await registerClient();
  const r = await get('/authorize?' + new URLSearchParams({response_type: 'code', client_id: id, redirect_uri: CALLBACK, state: 's'}));
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'));
  assert.equal(loc.searchParams.get('error'), 'invalid_request');
  assert.equal(loc.searchParams.get('state'), 's');
});

test('a different Google account is refused', async () => {
  const r = await signIn(await registerClient(), 'other-id-token');
  assert.equal(r.status, 403);
});

test('an unverifiable sign-in is refused', async () => {
  const r = await signIn(await registerClient(), 'garbage');
  assert.equal(r.status, 401);
});

test('owner sign-in returns code and state to the Claude callback', async () => {
  const r = await signIn(await registerClient());
  const redirect = new URL((await r.json()).redirect);
  assert.equal(redirect.origin + redirect.pathname, CALLBACK);
  assert.equal(redirect.searchParams.get('state'), 'st-1');
  assert.ok(redirect.searchParams.get('code'));
});

test('token exchange checks the PKCE verifier and codes work once', async () => {
  const id = await registerClient();
  assert.equal((await exchange(id, await codeFor(id), 'wrong-verifier')).status, 400);
  const code = await codeFor(id);
  const ok = await exchange(id, code);
  assert.equal(ok.status, 200);
  const t = await ok.json();
  assert.equal(t.token_type, 'Bearer');
  assert.ok(t.access_token && t.refresh_token);
  assert.equal((await exchange(id, code)).status, 400, 'a used code must fail');
});

test('a code from one client cannot be redeemed by another', async () => {
  const a = await registerClient(), b = await registerClient();
  assert.equal((await exchange(b, await codeFor(a))).status, 400);
});

test('tools: list_blocks, get_program, get_logs', async () => {
  const id = await registerClient();
  const {access_token} = await (await exchange(id, await codeFor(id))).json();
  const client = await mcpClient(access_token);
  const names = (await client.listTools()).tools.map(t => t.name).sort();
  assert.deepEqual(names, ['get_logs', 'get_program', 'list_blocks']);

  const blocks = JSON.parse((await call(client, 'list_blocks')).body);
  assert.deepEqual(blocks.blocks.map(b => b.id), ['hlm', 'next-block-20261221']);
  assert.equal(blocks.blocks[0].end, '2026-12-20');
  assert.equal(blocks.invalid[0].id, 'broken');
  assert.deepEqual(blocks.oneRepMaxKg, {squat: 150, bench: 120, deadlift: 205});

  const prog = JSON.parse((await call(client, 'get_program', {id: 'next-block-20261221'})).body);
  assert.equal(prog.days['w1-mon'].items[0].sets[0].load.pct, 0.75);
  assert.equal((await call(client, 'get_program', {id: 'missing'})).isError, true);
  assert.match((await call(client, 'get_program', {id: 'hlm'})).body, /built into the app/);

  const hlmW1 = JSON.parse((await call(client, 'get_logs', {block_id: 'hlm', week: 1})).body);
  assert.deepEqual(Object.keys(hlmW1.sessions), ['w1-mon']);
  assert.deepEqual(Object.keys(hlmW1.weeks), ['w1']);
  const nb = JSON.parse((await call(client, 'get_logs', {block_id: 'next-block-20261221'})).body);
  assert.deepEqual(Object.keys(nb.sessions), ['w1-mon'], 'prefix is removed and HLM logs are excluded');
  assert.equal(nb.sessions['w1-mon'].sets.bench[0].w, '90');
  assert.equal((await call(client, 'get_logs', {block_id: 'missing'})).isError, true);
  await client.close();
});

test('access tokens expire; refresh rotates and old refresh tokens fail', async () => {
  const id = await registerClient();
  const first = await (await exchange(id, await codeFor(id))).json();
  clock += 2 * 3600e3;
  const expired = await postJSON('/mcp', {jsonrpc: '2.0', id: 1, method: 'tools/list'});
  assert.equal(expired.status, 401);
  const refreshed = await postForm('/token', {grant_type: 'refresh_token', refresh_token: first.refresh_token, client_id: id});
  assert.equal(refreshed.status, 200);
  const second = await refreshed.json();
  const client = await mcpClient(second.access_token);
  assert.equal((await client.listTools()).tools.length, 3);
  await client.close();
  const reused = await postForm('/token', {grant_type: 'refresh_token', refresh_token: first.refresh_token, client_id: id});
  assert.equal(reused.status, 400);
});
