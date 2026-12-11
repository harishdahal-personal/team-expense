import express from './lib/miniExpress.js';
import { toCents, splitEvenly } from './domain/money.js';
import { computeSummary } from './domain/balances.js';
import { checkCreateTransaction, checkDeleteTransaction, checkAdmin } from './domain/permissions.js';
import { resolveActor } from './auth.js';
import { serveStatic, securityHeaders } from './lib/static.js';

export const CATEGORIES = ['court', 'shuttles', 'racket', 'repairs', 'gear', 'other'];
const MAX_CENTS = 10_000_000; // 100,000.00 per entry
const isoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) &&
  new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const todayIso = () => new Date().toISOString().slice(0, 10);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function createApp({ repo, authenticate, env = process.env, now = todayIso, webDir = null, webConfig = {} }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  // Public settings the browser needs to start signing in. Nothing secret goes here.
  app.get('/config.js', (_req, res) => {
    res.setHeader('content-type', 'text/javascript; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end('window.APP_CONFIG = ' + JSON.stringify(webConfig).replace(/</g, '\\u003c') + ';');
  });

  // Every other route needs a signed-in person who is a member of the team.
  app.use('/api', (req, _res, next) => {
    (async () => {
      const claims = await authenticate(req);
      if (!claims) fail(401, 'Sign in to continue.');
      const actor = await resolveActor(repo, claims, env);
      if (!actor) fail(403, 'Your account is not part of this team. Ask an admin to add your email.');
      req.actor = actor;
    })().then(() => next(), next);
  });

  app.get('/api/me', (req, res) => {
    const { id, name, email, role } = req.actor;
    res.json({ id, name, email, role });
  });

  app.get('/api/summary', wrap(async (_req, res) => {
    const [members, transactions, settings] = await Promise.all([repo.listMembers(), repo.listTransactions(), repo.getSettings()]);
    const summary = computeSummary({ members, transactions, alertBelowCents: settings.alertBelowCents, today: now() });
    res.json({ currencySymbol: settings.currencySymbol, alertBelowCents: settings.alertBelowCents, ...summary });
  }));

  app.get('/api/members', wrap(async (req, res) => {
    const members = await repo.listMembers();
    const admin = req.actor.role === 'admin';
    res.json(members.map((m) => ({ id: m.id, name: m.name, role: m.role, active: m.active, ...(admin ? { email: m.email, linked: !!m.authSubject } : {}) })));
  }));

  app.post('/api/members', wrap(async (req, res) => {
    const denied = checkAdmin(req.actor); if (denied) fail(403, denied);
    const { name, email, role } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 60) fail(400, 'Enter a name up to 60 characters.');
    if (email != null && (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) fail(400, 'Enter a valid email address.');
    if (role != null && !['admin', 'user'].includes(role)) fail(400, 'Role must be admin or user.');
    if (email && await repo.findMemberByEmail(email)) fail(409, 'That email already belongs to a member.');
    const m = await repo.createMember({ name: name.trim(), email: email || null, role: role || 'user' });
    await repo.addAudit(req.actor.id, 'member.create', { memberId: m.id });
    res.status(201).json(m);
  }));

  app.patch('/api/members/:id', wrap(async (req, res) => {
    const denied = checkAdmin(req.actor); if (denied) fail(403, denied);
    const id = Number(req.params.id);
    const target = await repo.getMember(id);
    if (!target) fail(404, 'Member not found.');
    const { name, role, active } = req.body || {};
    const patch = {};
    if (name !== undefined) { if (typeof name !== 'string' || !name.trim() || name.length > 60) fail(400, 'Enter a name up to 60 characters.'); patch.name = name.trim(); }
    if (role !== undefined) { if (!['admin', 'user'].includes(role)) fail(400, 'Role must be admin or user.'); patch.role = role; }
    if (active !== undefined) { if (typeof active !== 'boolean') fail(400, 'Active must be true or false.'); patch.active = active; }
    const losesAdmin = target.role === 'admin' && ((patch.role && patch.role !== 'admin') || patch.active === false);
    if (losesAdmin) {
      const others = (await repo.listMembers()).filter((m) => m.id !== id && m.role === 'admin' && m.active);
      if (!others.length) fail(409, 'The team needs at least one active admin.');
    }
    const m = await repo.updateMember(id, patch);
    await repo.addAudit(req.actor.id, 'member.update', { memberId: id, patch });
    res.json(m);
  }));

  app.patch('/api/settings', wrap(async (req, res) => {
    const denied = checkAdmin(req.actor); if (denied) fail(403, denied);
    const { currencySymbol, alertBelowCents } = req.body || {};
    const patch = {};
    if (currencySymbol !== undefined) { if (typeof currencySymbol !== 'string' || !currencySymbol.trim() || currencySymbol.length > 4) fail(400, 'Currency symbol must be 1 to 4 characters.'); patch.currencySymbol = currencySymbol.trim(); }
    if (alertBelowCents !== undefined) { if (!Number.isInteger(alertBelowCents) || alertBelowCents < 0 || alertBelowCents > MAX_CENTS) fail(400, 'Alert level must be a whole number of cents, zero or more.'); patch.alertBelowCents = alertBelowCents; }
    const s = await repo.saveSettings(patch);
    await repo.addAudit(req.actor.id, 'settings.update', patch);
    res.json(s);
  }));

  app.get('/api/transactions', wrap(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 500);
    const [txs, members] = await Promise.all([repo.listTransactions(), repo.listMembers()]);
    const names = new Map(members.map((m) => [m.id, m.name]));
    txs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
    res.json(txs.slice(0, limit).map((t) => ({
      ...t,
      memberName: t.memberId == null ? null : names.get(t.memberId) || null,
      splits: (t.splits || []).map((s) => ({ ...s, name: names.get(s.memberId) || null })),
      canDelete: !checkDeleteTransaction(req.actor, t)
    })));
  }));

  app.post('/api/transactions', wrap(async (req, res) => {
    const b = req.body || {};
    if (!['deposit', 'expense'].includes(b.type)) fail(400, 'Type must be deposit or expense.');
    const amountCents = toCents(b.amount);
    if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > MAX_CENTS) fail(400, 'Enter an amount above zero.');
    if (!isoDate(b.date)) fail(400, 'Enter the date as YYYY-MM-DD.');
    if (b.note != null && (typeof b.note !== 'string' || b.note.length > 80)) fail(400, 'Notes can be up to 80 characters.');

    const members = await repo.listMembers();
    const active = new Map(members.filter((m) => m.active).map((m) => [m.id, m]));
    const memberId = b.memberId == null ? null : Number(b.memberId);
    if (memberId != null && !active.has(memberId)) fail(400, 'That member is not on the team or is inactive.');

    const tx = { type: b.type, amountCents, date: b.date, note: (b.note || '').trim(), memberId, createdByMemberId: req.actor.id };
    if (b.type === 'deposit') {
      if (memberId == null) fail(400, 'Choose who paid the deposit.');
    } else {
      if (!CATEGORIES.includes(b.category)) fail(400, 'Choose a valid expense type.');
      const ids = Array.isArray(b.attendeeIds) ? [...new Set(b.attendeeIds.map(Number))] : [];
      if (!ids.length) fail(400, 'Choose at least one player to share the cost.');
      if (ids.some((id) => !active.has(id))) fail(400, 'Someone in the split is not on the team or is inactive.');
      tx.category = b.category;
      tx.splits = splitEvenly(amountCents, ids);
    }
    const denied = checkCreateTransaction(req.actor, tx); if (denied) fail(403, denied);
    const saved = await repo.addTransaction(tx);
    await repo.addAudit(req.actor.id, 'transaction.create', { id: saved.id, type: saved.type, amountCents });
    res.status(201).json(saved);
  }));

  app.delete('/api/transactions/:id', wrap(async (req, res) => {
    const tx = await repo.getTransaction(Number(req.params.id));
    if (!tx) fail(404, 'Entry not found.');
    const denied = checkDeleteTransaction(req.actor, tx); if (denied) fail(403, denied);
    await repo.deleteTransaction(tx.id);
    await repo.addAudit(req.actor.id, 'transaction.delete', { id: tx.id, type: tx.type, amountCents: tx.amountCents });
    res.status(204).end();
  }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  if (webDir) app.use(serveStatic(webDir, securityHeaders(webConfig.authority)));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Try again.' });
  });
  return app;
}
