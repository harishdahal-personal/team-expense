// Runs against a real SQL Server. Skipped unless SQL_TEST_SERVER is set (GitHub Actions sets it).
import { test, after } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRepoContract } from './repoContract.js';
import { runApiSuite } from './apiSuite.js';

if (!process.env.SQL_TEST_SERVER) {
  test('SQL Server tests skipped (SQL_TEST_SERVER not set)', { skip: true }, () => {});
} else {
  const { createMssqlDb } = await import('../src/repo/mssqlDb.js');
  const { createSqlRepo } = await import('../src/repo/sqlRepo.js');
  const { migrate } = await import('../src/repo/migrate.js');
  const db = await createMssqlDb({
    SQL_SERVER: process.env.SQL_TEST_SERVER, SQL_DATABASE: process.env.SQL_TEST_DATABASE || 'master',
    SQL_AUTH: 'password', SQL_USER: process.env.SQL_TEST_USER || 'sa', SQL_PASSWORD: process.env.SQL_TEST_PASSWORD, SQL_TRUST_CERT: 'true'
  });
  await migrate(db, path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations'));
  // Each test gets its own team, so tests do not see each other's data.
  const makeRepo = async () => createSqlRepo(db, await db.insert('Teams', 'TeamId', { Name: 'test ' + Math.random() }));
  runRepoContract('SQL store on SQL Server', makeRepo);
  runApiSuite('API on SQL Server', makeRepo);
  after(() => db.close());
}
