import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign, sign as cryptoSign } from 'node:crypto';
import { createJwksVerifier } from '../src/auth.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const ISS = 'https://login.example.test/tenant/v2.0', AUD = 'api-client-id';
const NOW = 1_800_000_000_000;

const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(claims, { key = privateKey, header = { alg: 'RS256', kid: 'k1' } } = {}) {
  const data = enc(header) + '.' + enc({ iss: ISS, aud: AUD, sub: 'user-1', exp: NOW / 1000 + 600, ...claims });
  const sig = cryptoSign('RSA-SHA256', Buffer.from(data), key).toString('base64url');
  return data + '.' + sig;
}
let fetches = 0;
const fetchImpl = async () => { fetches++; return { ok: true, json: async () => ({ keys: [jwk] }) }; };
const verify = createJwksVerifier({ issuer: ISS, jwksUri: 'https://x/jwks', audience: AUD, fetchImpl, nowMs: () => NOW });

test('accepts a valid token and caches the signing keys', async () => {
  const p = await verify(token({ email: 'a@example.com' }));
  assert.equal(p.sub, 'user-1');
  await verify(token({}));
  assert.equal(fetches, 1);
});

test('rejects wrong issuer, audience, expiry, signature, algorithm and key', async () => {
  await assert.rejects(verify(token({ iss: 'https://evil.example' })), /issuer/);
  await assert.rejects(verify(token({ aud: 'someone-else' })), /audience/);
  await assert.rejects(verify(token({ exp: NOW / 1000 - 1 })), /expired/);
  await assert.rejects(verify(token({}, { key: other.privateKey })), /signature/);
  await assert.rejects(verify(token({}, { header: { alg: 'none', kid: 'k1' } })), /algorithm/);
  await assert.rejects(verify(token({}, { header: { alg: 'RS256', kid: 'unknown' } })), /signing key/);
  await assert.rejects(verify('not.a.jwt.at.all'), /Malformed/);
});
