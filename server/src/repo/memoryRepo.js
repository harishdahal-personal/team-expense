// In-memory data store with the same methods the Azure SQL store will have (module M2b).
// Used for local development and for the automated tests. Data is lost when the process stops.

export function createMemoryRepo() {
  let nextMember = 1, nextTx = 1, nextAudit = 1;
  const members = [];
  const transactions = [];
  const audit = [];
  let settings = { currencySymbol: '$', alertBelowCents: 2000 };
  const clone = (x) => (x ? structuredClone(x) : x);

  return {
    async getSettings() { return clone(settings); },
    async saveSettings(patch) { settings = { ...settings, ...patch }; return clone(settings); },

    async listMembers() { return clone(members); },
    async getMember(id) { return clone(members.find((m) => m.id === id) || null); },
    async findMemberBySubject(sub) { return clone(members.find((m) => m.authSubject === sub) || null); },
    async findMemberByEmail(email) {
      const e = String(email).toLowerCase();
      return clone(members.find((m) => m.email && m.email.toLowerCase() === e) || null);
    },
    async createMember({ name, email = null, role = 'user', authSubject = null }) {
      const m = { id: nextMember++, name, email: email ? email.toLowerCase() : null, role, authSubject, active: true };
      members.push(m);
      return clone(m);
    },
    async updateMember(id, patch) {
      const m = members.find((x) => x.id === id);
      if (!m) return null;
      Object.assign(m, patch);
      return clone(m);
    },

    async listTransactions() { return clone(transactions); },
    async getTransaction(id) { return clone(transactions.find((t) => t.id === id) || null); },
    async addTransaction(tx) {
      const known = (id) => members.some((m) => m.id === id);
      const refs = [tx.createdByMemberId, ...(tx.memberId == null ? [] : [tx.memberId]), ...(tx.splits || []).map((s) => s.memberId)];
      if (!refs.every(known)) throw new Error('Unknown member in transaction');
      const t = { ...clone(tx), id: nextTx++, createdAt: new Date().toISOString() };
      transactions.push(t);
      return clone(t);
    },
    async deleteTransaction(id) {
      const i = transactions.findIndex((t) => t.id === id);
      if (i >= 0) transactions.splice(i, 1);
    },

    async addAudit(actorId, action, detail) {
      audit.push({ id: nextAudit++, actorId, action, detail, at: new Date().toISOString() });
    },
    async listAudit() { return clone(audit); }
  };
}
