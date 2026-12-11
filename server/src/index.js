import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createAuthenticator } from './auth.js';
import { createMemoryRepo } from './repo/memoryRepo.js';

// DB_KIND=mssql  Azure SQL (default in production)
// DB_KIND=memory in-memory, wiped on restart (local development only)
const production = process.env.NODE_ENV === 'production';
const kind = process.env.DB_KIND || (production ? 'mssql' : 'memory');

let repo;
if (kind === 'mssql') {
  const { createMssqlDb } = await import('./repo/mssqlDb.js');
  const { createSqlRepo, ensureTeam } = await import('./repo/sqlRepo.js');
  const db = await createMssqlDb();
  repo = createSqlRepo(db, await ensureTeam(db, process.env.TEAM_NAME));
} else if (kind === 'memory' && !production) {
  repo = createMemoryRepo();
} else {
  throw new Error('Unsupported DB_KIND "' + kind + '" for this environment.');
}

const webDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');
const webConfig = {
  devLogin: process.env.AUTH_MODE === 'dev',
  authority: process.env.OIDC_AUTHORITY || '',
  clientId: process.env.OIDC_WEB_CLIENT_ID || '',
  scope: process.env.OIDC_API_SCOPE || ''
};
const app = createApp({ repo, authenticate: createAuthenticator(), webDir, webConfig });
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`API listening on http://localhost:${port} (${kind} store)`));
