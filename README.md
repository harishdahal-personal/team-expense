# Sathibhai Expense Tracker (cloud version)

See `docs/PLAN.md` for the design, the rules and the module list.

- `db/schema.sql`: Azure SQL tables and the balance view.
- `server/`: the API. Needs Node 22 or newer. No packages to install.

## Run the API locally

```
cd server
AUTH_MODE=dev ADMIN_EMAILS=you@example.com npm start
```

In dev mode, send an `x-dev-user: you@example.com` header instead of a token. Dev mode refuses to start when `NODE_ENV=production`. The local store is in memory and is wiped when the process stops.

## Run the tests

```
cd server
npm test
```

## Production settings

| Setting | Meaning |
|---|---|
| `AUTH_MODE` | `oidc` (default) |
| `OIDC_ISSUER` | The token issuer from your Entra External ID tenant |
| `OIDC_JWKS_URI` | The tenant's signing keys URL |
| `OIDC_AUDIENCE` | The API's application (client) id |
| `ADMIN_EMAILS` | Comma-separated emails that may become the first admin |

## API

All routes need a signed-in team member.

| Route | Who |
|---|---|
| `GET /api/me` | everyone |
| `GET /api/summary` | everyone: fund balance, month spending, each player's balance, status and suggested top-up |
| `GET /api/members` | everyone (emails shown to admins only) |
| `GET /api/transactions` | everyone |
| `POST /api/transactions` | admin for anyone; users for their own deposits and the expenses they paid |
| `DELETE /api/transactions/:id` | admin any; users their own |
| `POST /api/members`, `PATCH /api/members/:id`, `PATCH /api/settings` | admin |
