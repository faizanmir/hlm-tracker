// HTTP routing for the MCP function: OAuth discovery and endpoints, then the authenticated /mcp endpoint.
// Works with any Express-style request (Cloud Functions in production, a small adapter in tests).
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';

const PROTECTED_RESOURCE_PATHS = ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'];
const AUTH_SERVER_PATHS = ['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp'];

function send(res, result) {
  if (result.location) { res.status(result.status).set('Location', result.location).end(); return; }
  if (result.html) { res.status(result.status).set('Content-Type', 'text/html; charset=utf-8').send(result.html); return; }
  res.status(result.status).set('Cache-Control', 'no-store').json(result.json);
}

// What an error log line says about the request. Never the Authorization header, tokens, codes or tool arguments.
function requestFacts(req) {
  const body = req.body;
  const messages = Array.isArray(body) ? body : body && typeof body === 'object' ? [body] : [];
  return {
    method: req.method,
    path: req.path,
    rpc: messages.map(m => m && m.method).filter(Boolean),
    grantType: req.path === '/token' && body ? body.grant_type : undefined,
    protocolVersion: req.get('mcp-protocol-version') || undefined,
    hasSession: !!req.get('mcp-session-id'),
    hasAuth: !!req.get('authorization'),
    accept: req.get('accept') || undefined,
    contentType: req.get('content-type') || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

// The parts of an error response body that are safe to log: the error code and its human message, from an OAuth error
// ({error, error_description|message}) or a JSON-RPC error ({error: {code, message}}). Anything else in the body (extra
// fields, the SDK's error data, HTML pages) is never logged, so a future error path cannot leak a secret through it.
export function errorSummary(body) {
  let x;
  try { x = JSON.parse(body); } catch { return body ? {format: 'non-json'} : {}; }
  const e = x && x.error;
  const str = v => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 200) : undefined);
  if (e && typeof e === 'object') return {error: str(e.code), message: str(e.message)};
  return {error: str(e), message: str(x && (x.error_description ?? x.message))};
}

// Logs every response with status 400 or above, and every exception, as one structured line each.
// The response body is captured from res.end, which both Express helpers and the MCP transport finish with.
function logErrors(req, res, log) {
  let body = '';
  const end = res.end;
  res.end = function (chunk, ...rest) {
    if (chunk != null && res.statusCode >= 400) body = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    return end.call(this, chunk, ...rest);
  };
  res.on('finish', () => {
    if (res.statusCode >= 400) log('warn', 'http error', {status: res.statusCode, ...errorSummary(body), ...requestFacts(req)});
  });
}

// baseUrl(req) gives the public origin, e.g. https://mcp-abc-el.a.run.app
// log(severity, message, fields) writes one structured log line; defaults to nothing.
export function createHandler({oauth, makeMcpServer, baseUrl, log = () => {}}) {
  const route = routeRequest({oauth, makeMcpServer, baseUrl});
  return async (req, res) => {
    logErrors(req, res, log);
    try {
      await route(req, res);
    } catch (e) {
      log('error', 'unhandled exception', {error: String(e && e.stack || e), ...requestFacts(req)});
      if (!res.headersSent) res.status(500).json({error: 'server_error'});
    }
  };
}

function routeRequest({oauth, makeMcpServer, baseUrl}) {
  return async (req, res) => {
    const base = baseUrl(req);
    const path = req.path;
    if (req.method === 'GET' && PROTECTED_RESOURCE_PATHS.includes(path)) return res.json(oauth.protectedResourceMetadata(base));
    if (req.method === 'GET' && AUTH_SERVER_PATHS.includes(path)) return res.json(oauth.authorizationServerMetadata(base));
    if (req.method === 'POST' && path === '/register') return send(res, await oauth.register(req.body));
    if (req.method === 'GET' && path === '/authorize') return send(res, await oauth.authorize(req.query, base));
    if (req.method === 'POST' && path === '/authorize/complete') return send(res, await oauth.completeSignIn(req.body, base));
    if (req.method === 'POST' && path === '/token') return send(res, await oauth.token(req.body));
    if (path === '/mcp') {
      const user = await oauth.authenticate(req.get('authorization'), base);
      if (!user) {
        res.status(401)
          .set('WWW-Authenticate', `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource", error="invalid_token"`)
          .json({error: 'invalid_token'});
        return;
      }
      // Stateless: a fresh server and transport per request, so any instance can answer any request.
      const server = makeMcpServer(user.uid);
      const transport = new StreamableHTTPServerTransport({sessionIdGenerator: undefined, enableJsonResponse: true});
      res.on('close', () => { transport.close(); server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }
    res.status(404).json({error: 'not_found'});
  };
}
