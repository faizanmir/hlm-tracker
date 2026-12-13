// OAuth 2.1 authorization server for the MCP endpoint (MCP authorization spec, 2025-06-18).
// Claude registers itself (RFC 7591), the owner signs in with Google through Firebase Auth on our page,
// and Claude receives opaque bearer tokens bound to the owner's uid and to this server's /mcp resource.
// Only hashes of codes and tokens are stored, so a leaked database copy holds nothing usable.
import {createHash} from 'node:crypto';

// Claude's hosted callback, plus loopback redirects for Claude Code.
const ALLOWED_REDIRECTS = [
  /^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/,
  /^https:\/\/claude\.com\/api\/mcp\/auth_callback$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\S*$/,
];
const ACCESS_TTL = 3600e3;
const REFRESH_TTL = 30 * 864e5;
const CODE_TTL = 5 * 60e3;
const PENDING_TTL = 10 * 60e3;

export const sha256 = s => createHash('sha256').update(s).digest('hex');
export const pkceS256 = verifier => createHash('sha256').update(verifier).digest('base64url');

function withParams(uri, params) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}
// JSON that is safe to place inside a <script> element.
const scriptJSON = v => JSON.stringify(v).replace(/</g, '\\u003c');
const escHtml = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

const PAGE_STYLE = `body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#0E1115;color:#E7EAEE;display:grid;place-items:center;min-height:100vh}
main{max-width:420px;padding:24px}h1{font-size:24px;margin:0 0 8px}p{color:#97A0AB}
button{font:600 16px system-ui;border:0;border-radius:8px;padding:12px 18px;background:#7F9CFF;color:#0E1115;cursor:pointer}`;

function messagePage(text) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HLM Tracker</title><style>${PAGE_STYLE}</style></head><body><main><h1>HLM Tracker</h1><p>${escHtml(text)}</p></main></body></html>`;
}

function signInPage(rid, firebaseConfig) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Claude to HLM Tracker</title><style>${PAGE_STYLE}</style></head>
<body><main><h1>Connect Claude</h1><p>Claude is asking to read your HLM tracker and save programs to it. Sign in with the Google account you use for the tracker.</p>
<button id="go">Sign in with Google</button><p id="msg" role="status"></p></main>
<script type="module">
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const RID=${scriptJSON(rid)};
const auth=getAuth(initializeApp(${scriptJSON(firebaseConfig)}));
const msg=document.getElementById('msg');
document.getElementById('go').addEventListener('click',async()=>{
  msg.textContent='Signing in…';
  let idToken;
  try{const r=await signInWithPopup(auth,new GoogleAuthProvider());idToken=await r.user.getIdToken()}
  catch(e){msg.textContent='Sign-in failed: '+(e.code||e.message);return}
  const res=await fetch('/authorize/complete',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({rid:RID,idToken})});
  const body=await res.json();
  if(!res.ok){msg.textContent=body.message;return}
  msg.textContent='Signed in. Returning to Claude…';location.href=body.redirect;
});
</script></body></html>`;
}

// store: {get(kind,id), put(kind,id,value), take(kind,id)}; take reads and deletes atomically.
// verifyIdToken resolves to {uid} or rejects. now() returns epoch ms. randomToken() returns an unguessable string.
export function createOAuth({store, now, randomToken, verifyIdToken, ownerUid, firebaseConfig}) {
  const resourceOf = base => base + '/mcp';

  const protectedResourceMetadata = base => ({
    resource: resourceOf(base),
    authorization_servers: [base],
    scopes_supported: ['programs'],
    bearer_methods_supported: ['header'],
    resource_name: 'HLM Tracker',
  });

  const authorizationServerMetadata = base => ({
    issuer: base,
    authorization_endpoint: base + '/authorize',
    token_endpoint: base + '/token',
    registration_endpoint: base + '/register',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['programs', 'offline_access'],
  });

  async function register(body) {
    const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
    if (!uris.length || !uris.every(u => typeof u === 'string' && ALLOWED_REDIRECTS.some(r => r.test(u)))) {
      return {status: 400, json: {error: 'invalid_redirect_uri', error_description: 'Only Claude callback URLs are accepted.'}};
    }
    const clientId = randomToken();
    const client = {
      client_id: clientId,
      client_id_issued_at: Math.floor(now() / 1000),
      client_name: String(body.client_name || '').slice(0, 100),
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
    await store.put('clients', clientId, client);
    return {status: 201, json: client};
  }

  async function authorize(q, base) {
    const client = q.client_id ? await store.get('clients', String(q.client_id)) : null;
    if (!client || !client.redirect_uris.includes(q.redirect_uri)) {
      return {status: 400, html: messagePage('This sign-in link is not valid. Remove and add the HLM Tracker connector in Claude again.')};
    }
    const back = params => ({status: 302, location: withParams(q.redirect_uri, {...params, state: q.state, iss: base})});
    if (q.response_type !== 'code') return back({error: 'unsupported_response_type'});
    if (!q.code_challenge || q.code_challenge_method !== 'S256') return back({error: 'invalid_request', error_description: 'PKCE with S256 is required.'});
    if (q.resource && q.resource !== resourceOf(base)) return back({error: 'invalid_target'});
    const rid = randomToken();
    await store.put('pending', rid, {
      client_id: client.client_id, redirect_uri: q.redirect_uri, code_challenge: q.code_challenge,
      state: q.state ?? null, resource: resourceOf(base), scope: q.scope || 'programs', exp: now() + PENDING_TTL,
    });
    return {status: 200, html: signInPage(rid, firebaseConfig)};
  }

  // Called by the sign-in page with the Firebase ID token. Issues the authorization code.
  async function completeSignIn(body, base) {
    const pending = body?.rid ? await store.take('pending', String(body.rid)) : null;
    if (!pending || pending.exp < now()) return {status: 400, json: {error: 'expired', message: 'This sign-in expired. Start again from Claude.'}};
    let user;
    try {
      user = await verifyIdToken(String(body.idToken || ''));
    } catch (e) {
      console.warn('ID token rejected', e.code || e.message);
      return {status: 401, json: {error: 'bad_token', message: 'Google sign-in could not be verified. Start again from Claude.'}};
    }
    if (user.uid !== ownerUid) return {status: 403, json: {error: 'not_owner', message: 'This tracker belongs to a different Google account.'}};
    const code = randomToken();
    await store.put('codes', sha256(code), {...pending, uid: user.uid, exp: now() + CODE_TTL});
    return {status: 200, json: {redirect: withParams(pending.redirect_uri, {code, state: pending.state, iss: base})}};
  }

  async function issueTokens(grant) {
    const access = randomToken();
    const refresh = randomToken();
    const base = {uid: grant.uid, client_id: grant.client_id, resource: grant.resource, scope: grant.scope};
    await store.put('tokens', sha256(access), {...base, kind: 'access', exp: now() + ACCESS_TTL});
    await store.put('tokens', sha256(refresh), {...base, kind: 'refresh', exp: now() + REFRESH_TTL});
    return {status: 200, json: {access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: grant.scope}};
  }

  async function token(body) {
    const fail = (error, error_description) => ({status: 400, json: {error, error_description}});
    if (body?.grant_type === 'authorization_code') {
      const code = body.code ? await store.take('codes', sha256(String(body.code))) : null;
      if (!code || code.exp < now()) return fail('invalid_grant', 'The code is invalid or expired.');
      if (code.client_id !== body.client_id || code.redirect_uri !== body.redirect_uri) return fail('invalid_grant', 'client_id or redirect_uri does not match.');
      if (!body.code_verifier || pkceS256(String(body.code_verifier)) !== code.code_challenge) return fail('invalid_grant', 'PKCE verification failed.');
      if (body.resource && body.resource !== code.resource) return fail('invalid_target', 'resource does not match.');
      return issueTokens(code);
    }
    if (body?.grant_type === 'refresh_token') {
      // Refresh tokens rotate: the presented one is consumed whether or not the checks pass.
      const old = body.refresh_token ? await store.take('tokens', sha256(String(body.refresh_token))) : null;
      if (!old || old.kind !== 'refresh' || old.exp < now()) return fail('invalid_grant', 'The refresh token is invalid or expired.');
      if (old.client_id !== body.client_id) return fail('invalid_grant', 'client_id does not match.');
      return issueTokens(old);
    }
    return fail('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }

  // Returns {uid} for a valid access token for this resource, else null.
  async function authenticate(authorizationHeader, base) {
    const m = /^Bearer (\S+)$/.exec(authorizationHeader || '');
    if (!m) return null;
    const t = await store.get('tokens', sha256(m[1]));
    if (!t || t.kind !== 'access' || t.exp < now() || t.resource !== resourceOf(base) || t.uid !== ownerUid) return null;
    return {uid: t.uid};
  }

  return {protectedResourceMetadata, authorizationServerMetadata, register, authorize, completeSignIn, token, authenticate};
}
