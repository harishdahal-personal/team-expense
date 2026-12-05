// Azure SQL / SQL Server connector using the "mssql" package (installed with `npm install`).
// Settings come from environment variables:
//   SQL_SERVER      e.g. sql-sathibhai.database.windows.net
//   SQL_DATABASE    e.g. sathibhai
//   SQL_AUTH        managed-identity  (App Service, no password stored anywhere)
//                   default           (your own sign-in: `az login`, Cloud Shell, or VS Code)
//                   password          (needs SQL_USER and SQL_PASSWORD; used for CI and local SQL Server)
//   SQL_TRUST_CERT  true to accept a self-signed certificate (local SQL Server in CI only)

export async function createMssqlDb(env = process.env) {
  const { default: sql } = await import('mssql');
  if (!env.SQL_SERVER || !env.SQL_DATABASE) throw new Error('SQL_SERVER and SQL_DATABASE must be set.');

  const config = {
    server: env.SQL_SERVER,
    database: env.SQL_DATABASE,
    options: { encrypt: true, trustServerCertificate: env.SQL_TRUST_CERT === 'true' },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 }
  };
  const auth = env.SQL_AUTH || 'managed-identity';
  if (auth === 'password') {
    config.user = env.SQL_USER; config.password = env.SQL_PASSWORD;
  } else if (auth === 'managed-identity') {
    config.authentication = { type: 'azure-active-directory-msi-app-service', options: {} };
  } else if (auth === 'default') {
    config.authentication = { type: 'azure-active-directory-default', options: {} };
  } else {
    throw new Error('Unknown SQL_AUTH: ' + auth);
  }
  const pool = await new sql.ConnectionPool(config).connect();

  const operations = (makeRequest) => {
    const run = (text, params = {}) => {
      const req = makeRequest();
      for (const [k, v] of Object.entries(params)) req.input(k, v === undefined ? null : v);
      return req.query(text);
    };
    return {
      async query(text, params) { return (await run(text, params)).recordset; },
      async execute(text, params) { return (await run(text, params)).rowsAffected[0] || 0; },
      async insert(table, idColumn, values) {
        const cols = Object.keys(values);
        const text = `INSERT INTO ${table} (${cols.join(', ')}) OUTPUT INSERTED.${idColumn} AS id VALUES (${cols.map((c) => '@' + c).join(', ')})`;
        return Number((await run(text, values)).recordset[0].id);
      }
    };
  };

  return {
    ...operations(() => pool.request()),
    async transaction(fn) {
      const tx = new sql.Transaction(pool);
      await tx.begin();
      try { const r = await fn(operations(() => new sql.Request(tx))); await tx.commit(); return r; }
      catch (e) { await tx.rollback(); throw e; }
    },
    close() { return pool.close(); }
  };
}
