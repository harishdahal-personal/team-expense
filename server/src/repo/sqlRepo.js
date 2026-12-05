// SQL store. Same methods as memoryRepo.js, written on top of a small database connector (`db`) so the
// same code runs on Azure SQL in production and on SQLite in tests. A connector provides:
//   query(sql, params)              -> array of row objects
//   execute(sql, params)            -> number of rows changed
//   insert(table, idColumn, values) -> id of the new row
//   transaction(fn)                 -> runs fn(connector) all-or-nothing
// Parameters are named: "@team" in the SQL, { team: 1 } in the params. Every query is scoped to one team.

const isoDay = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const isoTime = (v) => (v instanceof Date ? v.toISOString() : String(v));

const MEMBER_COLUMNS = { name: 'DisplayName', email: 'Email', role: 'Role', authSubject: 'AuthSubject', active: 'IsActive' };
const SETTING_COLUMNS = { currencySymbol: 'CurrencySymbol', alertBelowCents: 'AlertBelowCents' };

export async function ensureTeam(db, name = 'Sathibhai') {
  const rows = await db.query('SELECT TeamId FROM Teams ORDER BY TeamId', {});
  if (rows.length) return Number(rows[0].TeamId);
  return db.insert('Teams', 'TeamId', { Name: name });
}

export function createSqlRepo(db, teamId) {
  const team = { team: teamId };

  const toMember = (r) => r && {
    id: Number(r.MemberId), name: r.DisplayName, email: r.Email ?? null, role: r.Role,
    authSubject: r.AuthSubject ?? null, active: Boolean(r.IsActive)
  };
  const toTransaction = (r, splits) => {
    const t = {
      id: Number(r.TransactionId), type: r.Type, amountCents: Number(r.AmountCents), date: isoDay(r.TxDate),
      note: r.Note ?? '', memberId: r.MemberId == null ? null : Number(r.MemberId),
      createdByMemberId: Number(r.CreatedByMemberId), createdAt: isoTime(r.CreatedAt)
    };
    if (r.Type === 'expense') { t.category = r.Category; t.splits = splits || []; }
    return t;
  };
  const toSplit = (r) => ({ memberId: Number(r.MemberId), shareCents: Number(r.ShareCents) });

  const repo = {
    async getSettings() {
      const [r] = await db.query('SELECT CurrencySymbol, AlertBelowCents FROM Teams WHERE TeamId = @team', team);
      return { currencySymbol: r.CurrencySymbol, alertBelowCents: Number(r.AlertBelowCents) };
    },
    async saveSettings(patch) {
      const sets = Object.keys(patch).filter((k) => SETTING_COLUMNS[k]);
      if (sets.length) {
        const params = { ...team };
        sets.forEach((k) => { params['p_' + k] = patch[k]; });
        await db.execute(`UPDATE Teams SET ${sets.map((k) => `${SETTING_COLUMNS[k]} = @p_${k}`).join(', ')} WHERE TeamId = @team`, params);
      }
      return repo.getSettings();
    },

    async listMembers() {
      return (await db.query('SELECT * FROM Members WHERE TeamId = @team ORDER BY MemberId', team)).map(toMember);
    },
    async getMember(id) {
      const rows = await db.query('SELECT * FROM Members WHERE TeamId = @team AND MemberId = @id', { ...team, id });
      return toMember(rows[0]) || null;
    },
    async findMemberBySubject(sub) {
      const rows = await db.query('SELECT * FROM Members WHERE TeamId = @team AND AuthSubject = @sub', { ...team, sub });
      return toMember(rows[0]) || null;
    },
    async findMemberByEmail(email) {
      const rows = await db.query('SELECT * FROM Members WHERE TeamId = @team AND LOWER(Email) = @email', { ...team, email: String(email).toLowerCase() });
      return toMember(rows[0]) || null;
    },
    async createMember({ name, email = null, role = 'user', authSubject = null }) {
      const id = await db.insert('Members', 'MemberId', {
        TeamId: teamId, DisplayName: name, Email: email ? email.toLowerCase() : null, Role: role, AuthSubject: authSubject, IsActive: true
      });
      return repo.getMember(id);
    },
    async updateMember(id, patch) {
      const keys = Object.keys(patch).filter((k) => MEMBER_COLUMNS[k]);
      if (keys.length) {
        const params = { ...team, id };
        keys.forEach((k) => { params['p_' + k] = k === 'email' && patch[k] ? patch[k].toLowerCase() : patch[k]; });
        await db.execute(`UPDATE Members SET ${keys.map((k) => `${MEMBER_COLUMNS[k]} = @p_${k}`).join(', ')} WHERE TeamId = @team AND MemberId = @id`, params);
      }
      return repo.getMember(id);
    },

    async listTransactions() {
      const txs = await db.query('SELECT * FROM Transactions WHERE TeamId = @team ORDER BY TransactionId', team);
      const splits = await db.query(
        'SELECT s.TransactionId, s.MemberId, s.ShareCents FROM TransactionSplits s JOIN Transactions t ON t.TransactionId = s.TransactionId WHERE t.TeamId = @team ORDER BY s.TransactionId, s.MemberId', team);
      const byTx = new Map();
      for (const s of splits) {
        const k = Number(s.TransactionId);
        if (!byTx.has(k)) byTx.set(k, []);
        byTx.get(k).push(toSplit(s));
      }
      return txs.map((r) => toTransaction(r, byTx.get(Number(r.TransactionId))));
    },
    async getTransaction(id) {
      const rows = await db.query('SELECT * FROM Transactions WHERE TeamId = @team AND TransactionId = @id', { ...team, id });
      if (!rows.length) return null;
      const splits = (await db.query('SELECT MemberId, ShareCents FROM TransactionSplits WHERE TransactionId = @id ORDER BY MemberId', { id })).map(toSplit);
      return toTransaction(rows[0], splits);
    },
    async addTransaction(tx) {
      const id = await db.transaction(async (c) => {
        const newId = await c.insert('Transactions', 'TransactionId', {
          TeamId: teamId, Type: tx.type, AmountCents: tx.amountCents, TxDate: tx.date, Category: tx.category ?? null,
          Note: tx.note || null, MemberId: tx.memberId ?? null, CreatedByMemberId: tx.createdByMemberId
        });
        for (const s of tx.splits || []) {
          await c.execute('INSERT INTO TransactionSplits (TransactionId, MemberId, ShareCents) VALUES (@t, @m, @s)', { t: newId, m: s.memberId, s: s.shareCents });
        }
        return newId;
      });
      return repo.getTransaction(id);
    },
    async deleteTransaction(id) {
      await db.execute('DELETE FROM Transactions WHERE TeamId = @team AND TransactionId = @id', { ...team, id });
    },

    async addAudit(actorId, action, detail) {
      await db.insert('AuditLog', 'AuditId', { TeamId: teamId, ActorMemberId: actorId, Action: action, Detail: detail == null ? null : JSON.stringify(detail) });
    },
    async listAudit() {
      const rows = await db.query('SELECT * FROM AuditLog WHERE TeamId = @team ORDER BY AuditId', team);
      return rows.map((r) => ({ id: Number(r.AuditId), actorId: Number(r.ActorMemberId), action: r.Action, detail: r.Detail ? JSON.parse(r.Detail) : null, at: isoTime(r.At) }));
    }
  };
  return repo;
}
