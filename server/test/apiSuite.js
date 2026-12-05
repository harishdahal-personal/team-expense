import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createAuthenticator } from '../src/auth.js';

export function runApiSuite(label, makeRepo) {
  describe(label, () => {
  const env = { AUTH_MODE: 'dev', ADMIN_EMAILS: 'harish@example.com' };
  let server, base;

  before(async () => {
    const app = createApp({ repo: await makeRepo(), authenticate: createAuthenticator(env), env, now: () => '2026-11-03' });
    await new Promise((r) => { server = app.listen(0, r); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());

  async function call(who, method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(who ? { 'x-dev-user': who } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  const ADMIN = 'harish@example.com', SITA = 'sita@example.com', ROHAN = 'rohan@example.com';

  test('no token is 401; unknown email is 403', async () => {
    assert.equal((await call(null, 'GET', '/api/summary')).status, 401);
    assert.equal((await call('stranger@example.com', 'GET', '/api/summary')).status, 403);
  });

  test('first admin comes from ADMIN_EMAILS, then admin adds players by email', async () => {
    const me = await call(ADMIN, 'GET', '/api/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.role, 'admin');
    assert.equal((await call(ADMIN, 'POST', '/api/members', { name: 'Sita', email: SITA })).status, 201);
    assert.equal((await call(ADMIN, 'POST', '/api/members', { name: 'Rohan', email: ROHAN })).status, 201);
    assert.equal((await call(ADMIN, 'POST', '/api/members', { name: 'Dup', email: SITA })).status, 409);
    // Sita's first login links her to the member the admin created.
    const sita = await call(SITA, 'GET', '/api/me');
    assert.equal(sita.status, 200);
    assert.equal(sita.body.name, 'Sita');
    assert.equal(sita.body.role, 'user');
  });

  test('users cannot manage members or settings', async () => {
    assert.equal((await call(SITA, 'POST', '/api/members', { name: 'X' })).status, 403);
    assert.equal((await call(SITA, 'PATCH', '/api/settings', { alertBelowCents: 100 })).status, 403);
    assert.equal((await call(SITA, 'PATCH', '/api/members/1', { role: 'user' })).status, 403);
  });

  test('user records own deposit and own expense; admin records fund expense', async () => {
    const members = (await call(SITA, 'GET', '/api/members')).body;
    const id = Object.fromEntries(members.map((m) => [m.name, m.id]));
    assert.equal(members.find((m) => m.name === 'Sita').email, undefined); // emails stay private from users

    assert.equal((await call(SITA, 'POST', '/api/transactions', { type: 'deposit', memberId: id.Sita, amount: 60, date: '2026-11-01' })).status, 201);
    assert.equal((await call(ROHAN, 'POST', '/api/transactions', { type: 'deposit', memberId: id.Rohan, amount: 10, date: '2026-11-01' })).status, 201);
    const own = await call(SITA, 'POST', '/api/transactions', { type: 'expense', memberId: id.Sita, category: 'shuttles', amount: 64, date: '2026-11-02', attendeeIds: [id.Sita, id.Rohan, id.Harish || 1] });
    assert.equal(own.status, 201);
    assert.equal((await call(ADMIN, 'POST', '/api/transactions', { type: 'expense', memberId: null, category: 'court', amount: 42, date: '2026-11-03', attendeeIds: [1, id.Sita, id.Rohan] })).status, 201);
  });

  test('users are blocked from entries that are not their own', async () => {
    const members = (await call(SITA, 'GET', '/api/members')).body;
    const rohan = members.find((m) => m.name === 'Rohan').id;
    const base = { date: '2026-11-03' };
    assert.equal((await call(SITA, 'POST', '/api/transactions', { ...base, type: 'deposit', memberId: rohan, amount: 5 })).status, 403);
    assert.equal((await call(SITA, 'POST', '/api/transactions', { ...base, type: 'expense', memberId: null, category: 'court', amount: 42, attendeeIds: [rohan] })).status, 403);
    assert.equal((await call(SITA, 'POST', '/api/transactions', { ...base, type: 'expense', memberId: rohan, category: 'court', amount: 42, attendeeIds: [rohan] })).status, 403);
  });

  test('validation rejects bad input', async () => {
    const bad = (b) => call(ADMIN, 'POST', '/api/transactions', b);
    assert.equal((await bad({ type: 'deposit', memberId: 1, amount: -5, date: '2026-11-03' })).status, 400);
    assert.equal((await bad({ type: 'deposit', memberId: 1, amount: 5, date: '2026-13-45' })).status, 400);
    assert.equal((await bad({ type: 'deposit', memberId: 999, amount: 5, date: '2026-11-03' })).status, 400);
    assert.equal((await bad({ type: 'expense', memberId: null, category: 'nope', amount: 5, date: '2026-11-03', attendeeIds: [1] })).status, 400);
    assert.equal((await bad({ type: 'expense', memberId: null, category: 'court', amount: 5, date: '2026-11-03', attendeeIds: [] })).status, 400);
  });

  test('everyone sees the same team totals and balances', async () => {
    const a = (await call(ADMIN, 'GET', '/api/summary')).body;
    const s = (await call(SITA, 'GET', '/api/summary')).body;
    assert.deepEqual(a, s);
    assert.equal(s.members.length, 3);
    // fund = deposits (60 + 10) - fund expenses (42); the 64.00 was paid by Sita so does not touch the fund
    assert.equal(s.poolCents, 7000 - 4200);
    assert.equal(s.monthCents, 6400 + 4200);
    assert.equal(s.members.reduce((t, m) => t + m.balanceCents, 0), s.poolCents);
  });

  test('users delete only their own entries; admin can delete any', async () => {
    const txs = (await call(SITA, 'GET', '/api/transactions')).body;
    const sitaDeposit = txs.find((t) => t.type === 'deposit' && t.memberName === 'Sita');
    const rohanDeposit = txs.find((t) => t.type === 'deposit' && t.memberName === 'Rohan');
    assert.equal(sitaDeposit.canDelete, true);
    assert.equal(rohanDeposit.canDelete, false);
    assert.equal((await call(SITA, 'DELETE', `/api/transactions/${rohanDeposit.id}`)).status, 403);
    assert.equal((await call(SITA, 'DELETE', `/api/transactions/${sitaDeposit.id}`)).status, 204);
    assert.equal((await call(ADMIN, 'DELETE', `/api/transactions/${rohanDeposit.id}`)).status, 204);
  });

  test('the last admin cannot be removed; deactivated members lose access', async () => {
    assert.equal((await call(ADMIN, 'PATCH', '/api/members/1', { role: 'user' })).status, 409);
    assert.equal((await call(ADMIN, 'PATCH', '/api/members/1', { active: false })).status, 409);
    const rohan = (await call(ADMIN, 'GET', '/api/members')).body.find((m) => m.name === 'Rohan');
    assert.equal((await call(ADMIN, 'PATCH', `/api/members/${rohan.id}`, { active: false })).status, 200);
    assert.equal((await call(ROHAN, 'GET', '/api/me')).status, 403);
  });

  test('oidc mode refuses to start without provider settings; dev mode refuses production', () => {
    assert.throws(() => createAuthenticator({ AUTH_MODE: 'oidc' }), /OIDC_ISSUER/);
    assert.throws(() => createAuthenticator({ AUTH_MODE: 'dev', NODE_ENV: 'production' }), /production/);
  });
  });
}
