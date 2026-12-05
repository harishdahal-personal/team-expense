// SQLite connector using Node's built-in node:sqlite. For tests and quick local experiments only;
// production uses Azure SQL (mssqlDb.js). Needs Node 22.13 or newer.

import { DatabaseSync } from 'node:sqlite';

const bindable = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v]));

export function createSqliteDb(schemaSql, file = ':memory:') {
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON');
  if (schemaSql) raw.exec(schemaSql);
  const ops = {
    async query(sql, params) { return raw.prepare(sql).all(bindable(params)); },
    async execute(sql, params) { return Number(raw.prepare(sql).run(bindable(params)).changes); },
    async insert(table, _idColumn, values) {
      const cols = Object.keys(values);
      const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`;
      return Number(raw.prepare(sql).run(bindable(values)).lastInsertRowid);
    }
  };
  return {
    ...ops,
    async transaction(fn) {
      raw.exec('BEGIN');
      try { const r = await fn(ops); raw.exec('COMMIT'); return r; }
      catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    close() { raw.close(); }
  };
}
