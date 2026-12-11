// Sign-in with the OpenID Connect authorization code flow and PKCE, straight to Microsoft Entra External ID.
// The browser never holds a client secret. Tokens live in sessionStorage, so they are gone when the tab closes.

const KEY_TOKENS = 'sathibhai.tokens';
const KEY_FLOW = 'sathibhai.flow';
let cfg = {};
let refreshing = null;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export async function pkceChallenge(verifier) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
}
const redirectUri = () => location.origin + '/';
const scopes = () => ['openid', 'profile', 'email', 'offline_access', cfg.scope].filter(Boolean).join(' ');
const readJson = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
const saveTokens = (t) => sessionStorage.setItem(KEY_TOKENS, JSON.stringify(t));
const clearTokens = () => sessionStorage.removeItem(KEY_TOKENS);

async function tokenRequest(params) {
  const res = await fetch(cfg.authority + '/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, scope: scopes(), ...params })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || 'Sign-in failed');
  const old = readJson(KEY_TOKENS) || {};
  saveTokens({
    access: data.access_token,
    refresh: data.refresh_token || old.refresh || null,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000
  });
}

// Call once at start. Finishes a sign-in when the browser has just come back from the sign-in page.
// Returns an error message to show, or null.
export async function initAuth(config) {
  cfg = config || {};
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  const flow = readJson(KEY_FLOW);
  sessionStorage.removeItem(KEY_FLOW);
  history.replaceState(null, '', location.pathname);
  if (q.has('error')) return q.get('error_description') || 'Sign-in was cancelled.';
  if (!flow || flow.state !== q.get('state')) return 'Sign-in could not be verified. Please try again.';
  try {
    await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: flow.verifier });
    return null;
  } catch (e) { return e.message; }
}

export function isSignedIn() { const t = readJson(KEY_TOKENS); return !!(t && (t.access || t.refresh)); }

export async function signIn() {
  const verifier = randomString(48), state = randomString(16);
  sessionStorage.setItem(KEY_FLOW, JSON.stringify({ verifier, state }));
  const url = new URL(cfg.authority + '/oauth2/v2.0/authorize');
  url.search = new URLSearchParams({
    client_id: cfg.clientId, response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query',
    scope: scopes(), state, code_challenge: await pkceChallenge(verifier), code_challenge_method: 'S256'
  }).toString();
  location.assign(url.toString());
}

export function signOut() {
  clearTokens();
  location.assign(cfg.authority + '/oauth2/v2.0/logout?' + new URLSearchParams({ post_logout_redirect_uri: redirectUri() }));
}

// Returns a valid access token, refreshing it quietly when it is about to expire. Null means sign in again.
export async function getToken() {
  const t = readJson(KEY_TOKENS);
  if (!t) return null;
  if (t.access && t.expiresAt - Date.now() > 60000) return t.access;
  if (!t.refresh) { clearTokens(); return null; }
  refreshing = refreshing || tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh }).finally(() => { refreshing = null; });
  try { await refreshing; return (readJson(KEY_TOKENS) || {}).access || null; }
  catch { clearTokens(); return null; }
}
