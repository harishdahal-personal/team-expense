// Shared helpers for tests that run against the SQL store.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createSqliteDb } from '../src/repo/sqliteDb.js';
import { createSqlRepo, ensureTeam } from '../src/repo/sqlRepo.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// SQLite flavour of db/migrations/001_initial.sql: same tables and columns, only the type names differ.
const schema = readFileSync(path.join(here, 'schema.sqlite.sql'), 'utf8');

export async function makeSqliteRepo() {
  const db = createSqliteDb(schema);
  return createSqlRepo(db, await ensureTeam(db, 'Test team'));
}
