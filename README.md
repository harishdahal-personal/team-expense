# Sathibhai Expense Tracker (cloud version)

See `docs/PLAN.md` for the design, the rules and the module list.

- `db/migrations/`: numbered SQL files for Azure SQL (tables, balance view). Applied once each by `npm run migrate`.
- `docs/AZURE_SETUP.md`: creating the Azure database.
- `web/`: the web app (plain HTML, CSS and JavaScript, no build step). The API serves it.
- `server/`: the API. Needs Node 22.13 or newer. Run `npm install` once (it installs only the SQL Server driver, which tests and local development do not need).

## Run the API locally

```
cd server
AUTH_MODE=dev ADMIN_EMAILS=you@example.com npm start
```

Then open http://localhost:3000. In dev mode the sign-in page asks for an email address instead of using the real sign-in service. The first admin is the address in `ADMIN_EMAILS`; add other players from the admin section, then sign out and in as them to see the player view.

For API calls without the web app, send an `x-dev-user: you@example.com` header instead of a token. Dev mode refuses to start when `NODE_ENV=production`. The local store is in memory and is wiped when the process stops.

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
| `ADMIN_EMAILS` | Comma-separated emails that may become the first admin, for example `harishdahal335@gmail.com` |
| `DB_KIND` | `mssql` (default in production) or `memory` (local only) |
| `SQL_SERVER`, `SQL_DATABASE` | Azure SQL server name and database name |
| `SQL_AUTH` | `managed-identity` (App Service), `default` (your own `az login`) or `password` |
| `OIDC_AUTHORITY` | Sign-in address sent to the browser, e.g. `https://sathibhai.ciamlogin.com/<tenant id>` |
| `OIDC_WEB_CLIENT_ID` | The web app's application (client) id |
| `OIDC_API_SCOPE` | `api://<API client id>/access` |
| `TEAM_NAME` | Name given to the team the first time the API starts (default `Sathibhai`) |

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
