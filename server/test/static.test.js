import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { createMemoryRepo } from '../src/repo/memoryRepo.js';

let server, base;
before(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'web-'));
  await writeFile(path.join(dir, 'index.html'), '<h1>home</h1>');
  await writeFile(path.join(dir, 'app.js'), 'export {}');
  await writeFile(path.join(path.dirname(dir), 'secret.txt'), 'top secret'); // outside the web folder
  await mkdir(path.join(dir, 'sub'));
  const app = createApp({
    repo: createMemoryRepo(), authenticate: async () => null, webDir: dir,
    webConfig: { devLogin: false, authority: 'https://login.example.test/tenant', clientId: 'web-id', scope: 'api://x/access' }
  });
  await new Promise((r) => { server = app.listen(0, r); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('serves files with security headers', async () => {
  const res = await fetch(base + '/app.js');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.match(res.headers.get('content-security-policy'), /connect-src 'self' https:\/\/login\.example\.test/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('unknown pages return the app; unknown files and API paths do not', async () => {
  assert.equal(await (await fetch(base + '/')).text(), '<h1>home</h1>');
  assert.equal(await (await fetch(base + '/some/page')).text(), '<h1>home</h1>');
  assert.equal((await fetch(base + '/missing.js')).status, 404);
  assert.equal((await fetch(base + '/api/nothing')).status, 401); // API paths always need sign-in
});

test('cannot read files outside the web folder', async () => {
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt']) {
    const res = await fetch(base + p);
    assert.notEqual(await res.text(), 'top secret', p);
  }
});

test('config.js exposes only the public settings', async () => {
  const text = await (await fetch(base + '/config.js')).text();
  assert.match(text, /^window\.APP_CONFIG = \{/);
  assert.match(text, /"clientId":"web-id"/);
  assert.ok(!/secret/i.test(text));
});
