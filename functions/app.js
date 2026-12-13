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

// baseUrl(req) gives the public origin, e.g. https://mcp-abc-el.a.run.app
export function createHandler({oauth, makeMcpServer, baseUrl}) {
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
