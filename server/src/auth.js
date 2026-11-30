// Authentication: the API only accepts standard OpenID Connect access/ID tokens (JWTs).
// That keeps one design for the web app, the Android app and the iOS app, and lets the identity
// provider (Microsoft Entra External ID) offer email+password, Google and Facebook sign-in.
//
// Two modes:
//   AUTH_MODE=oidc  validate "Authorization: Bearer <jwt>" against the provider's public keys (production)
//   AUTH_MODE=dev   trust an "x-dev-user: someone@example.com" header (local development only)
//
// Token checking uses only Node's built-in crypto. Only RS256 signatures are accepted.

import { createPublicKey, verify as cryptoVerify } from 'node:crypto';

const b64url = (s) => Buffer.from(s, 'base64url');
const KEY_CACHE_MS = 60 * 60 * 1000;

export function createJwksVerifier({ issuer, jwksUri, audience, fetchImpl = fetch, nowMs = () => Date.now() }) {
  let keys = new Map(), loadedAt = 0;

  async function loadKeys() {
    const res = await fetchImpl(jwksUri);
    if (!res.ok) throw new Error('Could not load signing keys');
    const { keys: list } = await res.json();
    keys = new Map(list.filter((k) => k.kty === 'RSA' && k.kid).map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
    loadedAt = nowMs();
  }

  return async function verifyToken(token) {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Malformed token');
    const header = JSON.parse(b64url(parts[0]).toString('utf8'));
    if (header.alg !== 'RS256') throw new Error('Unsupported algorithm');
    if (!keys.size || nowMs() - loadedAt > KEY_CACHE_MS) await loadKeys();
    let key = keys.get(header.kid);
    if (!key) { await loadKeys(); key = keys.get(header.kid); } // the provider may have rotated its keys
    if (!key) throw new Error('Unknown signing key');
    const ok = cryptoVerify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, b64url(parts[2]));
    if (!ok) throw new Error('Bad signature');

    const p = JSON.parse(b64url(parts[1]).toString('utf8'));
    const nowSec = Math.floor(nowMs() / 1000);
    if (p.iss !== issuer) throw new Error('Wrong issuer');
    const aud = Array.isArray(p.aud) ? p.aud : [p.aud];
    if (!aud.includes(audience)) throw new Error('Wrong audience');
    if (typeof p.exp !== 'number' || p.exp <= nowSec) throw new Error('Token expired');
    if (typeof p.nbf === 'number' && p.nbf > nowSec + 60) throw new Error('Token not valid yet');
    if (!p.sub) throw new Error('Missing subject');
    return p;
  };
}

export function createAuthenticator(env = process.env, deps = {}) {
  const mode = env.AUTH_MODE || 'oidc';

  if (mode === 'dev') {
    if (env.NODE_ENV === 'production') throw new Error('AUTH_MODE=dev is not allowed when NODE_ENV=production');
    return async (req) => {
      const email = req.get('x-dev-user');
      if (!email) return null;
      return { sub: 'dev:' + email.toLowerCase(), email, name: email.split('@')[0], emailVerified: true };
    };
  }

  if (mode !== 'oidc') throw new Error('Unknown AUTH_MODE: ' + mode);
  const { OIDC_ISSUER, OIDC_JWKS_URI, OIDC_AUDIENCE } = env;
  if (!OIDC_ISSUER || !OIDC_JWKS_URI || !OIDC_AUDIENCE) {
    throw new Error('OIDC_ISSUER, OIDC_JWKS_URI and OIDC_AUDIENCE must be set when AUTH_MODE=oidc');
  }
  const verifyToken = createJwksVerifier({ issuer: OIDC_ISSUER, jwksUri: OIDC_JWKS_URI, audience: OIDC_AUDIENCE, ...deps });
  return async (req) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return null;
    try {
      const payload = await verifyToken(token);
      const email = payload.email || (Array.isArray(payload.emails) ? payload.emails[0] : null) || null;
      return {
        sub: String(payload.sub),
        email,
        name: payload.name || (email ? email.split('@')[0] : 'Player'),
        emailVerified: payload.email_verified !== false
      };
    } catch {
      return null;
    }
  };
}

// Finds the team member for a signed-in person.
//  1. Already linked: same identity subject.
//  2. First login: an admin already added them, matched by verified email. Link the identity.
//  3. Very first admin: an email listed in ADMIN_EMAILS creates the admin when the team has none.
// Anyone else is not part of the team and gets no access.
export async function resolveActor(repo, claims, env = process.env) {
  if (!claims) return null;
  const linked = await repo.findMemberBySubject(claims.sub);
  if (linked) return linked.active ? linked : null;
  if (!claims.email || !claims.emailVerified) return null;

  const invited = await repo.findMemberByEmail(claims.email);
  if (invited && !invited.authSubject && invited.active) {
    return repo.updateMember(invited.id, { authSubject: claims.sub });
  }
  if (invited) return null; // that email is already tied to a different login

  const adminEmails = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const members = await repo.listMembers();
  if (adminEmails.includes(claims.email.toLowerCase()) && !members.some((m) => m.role === 'admin')) {
    return repo.createMember({ name: claims.name, email: claims.email, role: 'admin', authSubject: claims.sub });
  }
  return null;
}
