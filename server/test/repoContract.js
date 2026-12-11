// Behaviour every store must have. Run against the in-memory store, SQLite, and (in CI) real SQL Server.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

export function runRepoContract(label, makeRepo) {
  describe(label, () => {
    test('settings default and update', async () => {
      const repo = await makeRepo();
      assert.deepEqual(await repo.getSettings(), { currencySymbol: '$', alertBelowCents: 2000 });
      assert.deepEqual(await repo.saveSettings({ alertBelowCents: 3500 }), { currencySymbol: '$', alertBelowCents: 3500 });
      assert.equal((await repo.saveSettings({ currencySymbol: 'Rs' })).currencySymbol, 'Rs');
      assert.equal((await repo.getSettings()).alertBelowCents, 3500);
    });

    test('members: create, find by email (any case) and subject, update', async () => {
      const repo = await makeRepo();
      const a = await repo.createMember({ name: 'Aarav', email: 'Aarav@Example.com', role: 'admin', authSubject: 'sub-a' });
      const b = await repo.createMember({ name: 'Bikash' });
      assert.deepEqual([a.id, b.id].every(Number.isInteger), true);
      assert.deepEqual({ ...a, id: 0 }, { id: 0, name: 'Aarav', email: 'aarav@example.com', role: 'admin', authSubject: 'sub-a', active: true });
      assert.equal(b.email, null);
      assert.equal((await repo.findMemberByEmail('AARAV@example.com')).id, a.id);
      assert.equal((await repo.findMemberBySubject('sub-a')).id, a.id);
      assert.equal(await repo.findMemberBySubject('nobody'), null);
      assert.equal(await repo.getMember(9999), null);
      const u = await repo.updateMember(b.id, { name: 'Bikash K', active: false, authSubject: 'sub-b' });
      assert.equal(u.name, 'Bikash K'); assert.equal(u.active, false); assert.equal(u.authSubject, 'sub-b');
      assert.equal((await repo.listMembers()).length, 2);
    });

    test('transactions: deposit, expense with splits, list, get, delete', async () => {
      const repo = await makeRepo();
      const a = await repo.createMember({ name: 'A' }), b = await repo.createMember({ name: 'B' });
      const dep = await repo.addTransaction({ type: 'deposit', memberId: a.id, amountCents: 5000, date: '2026-11-01', note: '', createdByMemberId: a.id });
      assert.equal(dep.type, 'deposit'); assert.equal(dep.amountCents, 5000); assert.equal(dep.date, '2026-11-01');
      assert.equal(dep.memberId, a.id); assert.equal(dep.note, '');
      const exp = await repo.addTransaction({
        type: 'expense', category: 'court', memberId: null, amountCents: 4201, date: '2026-11-02', note: 'Tue 7pm',
        createdByMemberId: a.id, splits: [{ memberId: a.id, shareCents: 2101 }, { memberId: b.id, shareCents: 2100 }]
      });
      assert.equal(exp.memberId, null); assert.equal(exp.category, 'court'); assert.equal(exp.note, 'Tue 7pm');
      assert.deepEqual(exp.splits, [{ memberId: a.id, shareCents: 2101 }, { memberId: b.id, shareCents: 2100 }]);
      const all = await repo.listTransactions();
      assert.equal(all.length, 2);
      assert.deepEqual(all.find((t) => t.id === exp.id).splits, exp.splits);
      assert.equal((await repo.getTransaction(dep.id)).amountCents, 5000);
      await repo.deleteTransaction(exp.id);
      assert.equal(await repo.getTransaction(exp.id), null);
      assert.equal((await repo.listTransactions()).length, 1);
    });

    test('a failed expense leaves nothing behind', async () => {
      const repo = await makeRepo();
      const a = await repo.createMember({ name: 'A' });
      await assert.rejects(repo.addTransaction({
        type: 'expense', category: 'court', memberId: null, amountCents: 1000, date: '2026-11-02', createdByMemberId: a.id,
        splits: [{ memberId: a.id, shareCents: 500 }, { memberId: 424242, shareCents: 500 }] // unknown member
      }));
      assert.equal((await repo.listTransactions()).length, 0);
    });

    test('audit entries are kept in order', async () => {
      const repo = await makeRepo();
      const a = await repo.createMember({ name: 'A' });
      await repo.addAudit(a.id, 'member.create', { memberId: 5 });
      await repo.addAudit(a.id, 'settings.update', null);
      const log = await repo.listAudit();
      assert.deepEqual(log.map((e) => e.action), ['member.create', 'settings.update']);
      assert.deepEqual(log[0].detail, { memberId: 5 });
    });
  });
}
