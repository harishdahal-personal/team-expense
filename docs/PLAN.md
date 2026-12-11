# Sathibhai Expense Tracker: cloud plan

Goal: one shared, logged-in version of the tracker that everyone in the group sees the same data in, on the web now and in the app stores later.

## Decisions

| Area | Choice | Why |
|---|---|---|
| Database | Azure SQL Database | A ledger is relational: balances are sums over deposits, expenses and splits, and entries must be saved all-or-nothing. Azure has a free offer for one small database; confirm its current limits before relying on it. |
| API | Node 22 service in this repo (`server/`), no third-party packages | Small, easy to review, runs unchanged on Azure App Service, and works the same for the web app and the phone apps. |
| Hosting | Azure App Service (Linux) serving the API and the web app | One deployable unit. Deployed from GitHub Actions. |
| Sign-in | OpenID Connect tokens from Microsoft Entra External ID | One identity service offering email and password, Google and Facebook. The API only checks signed tokens, so web, Android and iOS all use the same login. |
| Why not Static Web Apps sign-in | Its built-in sign-in does not include Google or Facebook on the free plan, and cookie sessions are awkward in store apps | Token sign-in avoids both problems. |
| Money | Whole cents in the database and API | No rounding drift. Splits always add up exactly. |
| Roles | `admin` and `user`, enforced on the server | Hiding buttons in the app is not security. |
| Phone apps | Web app as an installable app (PWA) first, then a Capacitor wrapper for Google Play and the App Store | One code base for all three. |

## Rules

- **Admin:** manages everything. Adds players, changes roles and settings, records deposits and expenses for anyone, including costs paid from the fund. Deletes any entry.
- **User:** sees the fund balance, total spending, and every player's balance and suggested top-up. Records a deposit paid in by themselves, or an expense they paid out of their own pocket. Deletes only those entries.
- A person can only sign in if an admin has added their email, or their email is in `ADMIN_EMAILS` and the team has no admin yet.
- The team always keeps at least one active admin.

## Modules

| # | Module | Status |
|---|---|---|
| M0 | Plan and decisions (this file) | Done |
| M1 | Database schema (`db/migrations/001_initial.sql`) | Written. Not yet run against Azure SQL. |
| M2 | API: balances, permissions, token sign-in, routes, 16 automated tests (`server/`) | Done on an in-memory store |
| M2b | Azure SQL store, migration runner, shared store tests, GitHub Actions test run against a real SQL Server, Azure setup guide (`docs/AZURE_SETUP.md`) | Done. Azure database `sql-sathibhai.database.windows.net` created with tables. The GitHub SQL Server test run is not yet confirmed. |
| M3 | Sign-in setup: Entra External ID tenant, password flow, Google and Facebook apps (`docs/AUTH_SETUP.md`) | Phase 1 (email and password): tenant created, issuer and signing keys confirmed. Still needed: which app id is the API and which is the web app. Phase 2: Google and Facebook, later. |
| M4 | Web app (`web/`): sign-in, calls the API, player and admin screens, mobile layout | Built. Tested in a browser with local test sign-in and with a mock sign-in service. Not yet tried with the real Entra sign-in. |
| M5 | Azure deployment: App Service, SQL, GitHub Actions workflow, settings | After M4 |
| M6 | Phone apps: install-to-home-screen, then store packaging and listings | After M5 |
| M7 | Hardening: rate limits, backups, activity log screen, privacy policy and account deletion (the stores require both) | After M5 |

## What the team has to provide

1. An Azure subscription, and who will own it.
2. Someone to create the Entra External ID tenant (M3). Google needs an OAuth client from Google Cloud Console. Facebook needs an app from Meta for Developers, and Facebook may require app review before the public can use it.
3. The email address of the first admin (set as `ADMIN_EMAILS`).
4. Google Play developer account (one-off fee) when M6 starts. An Apple developer account (yearly fee) if iPhone users matter. Apple expects apps that offer Google or Facebook sign-in to also offer a comparable option, so Sign in with Apple may be needed.

## Open questions

- One team only, or several groups? The schema has a Teams table so several are possible later, but the API currently serves one.
- Should regular users really see every player's balance? The requirements say yes, so that is what is built.
