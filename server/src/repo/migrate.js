// Applies the numbered .sql files in db/migrations to a SQL Server database, once each, in order.
// Files may contain "GO" on its own line to separate batches (needed before CREATE VIEW).

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export function splitBatches(sqlText) {
  return sqlText.split(/^\s*GO\s*$/gim).map((b) => b.trim()).filter(Boolean);
}

export async function migrate(db, dir) {
  await db.execute(
    "IF OBJECT_ID('dbo.SchemaMigrations') IS NULL CREATE TABLE dbo.SchemaMigrations (Name VARCHAR(100) PRIMARY KEY, AppliedAt DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME())", {});
  const done = new Set((await db.query('SELECT Name FROM dbo.SchemaMigrations', {})).map((r) => r.Name));
  const files = (await readdir(dir)).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  const applied = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const batches = splitBatches(await readFile(path.join(dir, file), 'utf8'));
    await db.transaction(async (c) => {
      for (const b of batches) await c.execute(b, {});
      await c.execute('INSERT INTO dbo.SchemaMigrations (Name) VALUES (@name)', { name: file });
    });
    applied.push(file);
  }
  return applied;
}
