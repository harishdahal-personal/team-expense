import test from 'node:test';
import assert from 'node:assert/strict';
import { toCents, splitEvenly } from '../src/domain/money.js';
import { computeSummary } from '../src/domain/balances.js';
import { checkCreateTransaction, checkDeleteTransaction, checkAdmin } from '../src/domain/permissions.js';

test('splitEvenly always adds up to the amount', () => {
  const shares = splitEvenly(10000, [1, 2, 3]); // 100.00 between 3
  assert.deepEqual(shares.map((s) => s.shareCents), [3334, 3333, 3333]);
  assert.equal(shares.reduce((a, s) => a + s.shareCents, 0), 10000);
  assert.equal(toCents(0.1 + 0.2), 30);
});

test('balances: deposits, personal payments and shares; fund balance matches', () => {
  const members = [1, 2, 3].map((id) => ({ id, name: 'P' + id, active: true }));
  const transactions = [
    { type: 'deposit', memberId: 1, amountCents: 10000, date: '2026-10-01' },
    { type: 'deposit', memberId: 2, amountCents: 3000, date: '2026-10-01' },
    { type: 'deposit', memberId: 3, amountCents: 5000, date: '2026-10-01' },
    { type: 'expense', memberId: null, amountCents: 4200, date: '2026-10-06', splits: splitEvenly(4200, [1, 2, 3]) },
    { type: 'expense', memberId: 1, amountCents: 6000, date: '2026-10-10', splits: splitEvenly(6000, [1, 2, 3]) }
  ];
  const s = computeSummary({ members, transactions, alertBelowCents: 2000, today: '2026-10-20' });
  const bal = Object.fromEntries(s.members.map((m) => [m.memberId, m.balanceCents]));
  assert.deepEqual(bal, { 1: 10000 + 6000 - 1400 - 2000, 2: 3000 - 1400 - 2000, 3: 5000 - 1400 - 2000 });
  // Total of member balances equals the fund balance.
  assert.equal(Object.values(bal).reduce((a, b) => a + b, 0), s.poolCents);
  assert.equal(s.poolCents, 18000 - 4200);
  assert.equal(s.monthCents, 10200);
  const p2 = s.members.find((m) => m.memberId === 2);
  assert.equal(p2.status, 'debt'); // 3000 - 3400 = -400
  assert.equal(p2.flagged, true);
  assert.ok(p2.suggestedCents > 0 && p2.suggestedCents % 500 === 0);
  assert.equal(s.members[0].memberId, 2); // lowest balance first
});

test('inactive members are never flagged', () => {
  const s = computeSummary({ members: [{ id: 1, name: 'A', active: false }], transactions: [], alertBelowCents: 2000, today: '2026-10-20' });
  assert.equal(s.members[0].flagged, false);
});

test('permission rules', () => {
  const admin = { id: 1, role: 'admin' }, user = { id: 2, role: 'user' };
  assert.equal(checkAdmin(admin), null);
  assert.ok(checkAdmin(user));
  // admin can do anything
  assert.equal(checkCreateTransaction(admin, { type: 'expense', memberId: null }), null);
  assert.equal(checkCreateTransaction(admin, { type: 'deposit', memberId: 2 }), null);
  // users: own deposit yes, someone else's no
  assert.equal(checkCreateTransaction(user, { type: 'deposit', memberId: 2 }), null);
  assert.ok(checkCreateTransaction(user, { type: 'deposit', memberId: 3 }));
  // users: expense they paid yes, from the fund or paid by another no
  assert.equal(checkCreateTransaction(user, { type: 'expense', memberId: 2 }), null);
  assert.ok(checkCreateTransaction(user, { type: 'expense', memberId: null }));
  assert.ok(checkCreateTransaction(user, { type: 'expense', memberId: 3 }));
  // delete
  assert.equal(checkDeleteTransaction(user, { createdByMemberId: 2, memberId: 2 }), null);
  assert.ok(checkDeleteTransaction(user, { createdByMemberId: 1, memberId: 2 })); // admin recorded it for them
  assert.equal(checkDeleteTransaction(admin, { createdByMemberId: 2, memberId: 2 }), null);
});
