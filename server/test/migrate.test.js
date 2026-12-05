import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitBatches } from '../src/repo/migrate.js';

test('splitBatches splits on GO lines only', () => {
  assert.deepEqual(splitBatches('A;\nGO\nB;\n  go  \nC;'), ['A;', 'B;', 'C;']);
  assert.deepEqual(splitBatches('SELECT 1 AS GOAL;'), ['SELECT 1 AS GOAL;']);
});

test('the initial migration splits into batches with the view in its own batch', () => {
  const batches = splitBatches(readFileSync(new URL('../../db/migrations/001_initial.sql', import.meta.url), 'utf8'));
  assert.ok(batches.length >= 2);
  assert.ok(batches.some((b) => /^CREATE VIEW dbo\.MemberBalances/m.test(b)));
  assert.ok(batches.filter((b) => /CREATE VIEW/.test(b)).every((b) => b.startsWith('CREATE VIEW') || /^--/.test(b)));
});
