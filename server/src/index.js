import { createApp } from './app.js';
import { createAuthenticator } from './auth.js';
import { createMemoryRepo } from './repo/memoryRepo.js';

// Module M2b replaces the in-memory store with Azure SQL. Until then the server runs for local development only.
if (process.env.NODE_ENV === 'production') {
  throw new Error('The in-memory store cannot be used in production. Azure SQL store arrives in module M2b.');
}
const app = createApp({ repo: createMemoryRepo(), authenticate: createAuthenticator() });
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
