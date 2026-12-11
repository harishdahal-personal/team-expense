// Usage:  SQL_SERVER=... SQL_DATABASE=... SQL_AUTH=default node scripts/migrate.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMssqlDb } from '../src/repo/mssqlDb.js';
import { migrate } from '../src/repo/migrate.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations');
const db = await createMssqlDb();
try {
  const applied = await migrate(db, dir);
  console.log(applied.length ? 'Applied: ' + applied.join(', ') : 'Database is already up to date.');
} finally {
  await db.close();
}
