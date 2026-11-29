# Testing

## Phase 5A
See the verification and acceptance tests in `docs/PHASE5A.md`.

## Phase 4: run where it was written
- Phase 4 migration applied on a PostgreSQL 16 database holding earlier data. 22 equipment checks passed
  (valid rows accepted, invalid rows blocked, earlier sample row intact).
- Prisma schema columns matched the database on 264 columns (name, type, length, nullability).
- 33 unit tests passed; syntax check of 100 files and local import check passed.
- Partial type check with temporary stand-in types for libraries that were not installed. It reported no errors
  in the new Phase 4 files; the errors it reported in older files come from the stand-ins.
  This is not a replacement for `npm run typecheck` and `npm run build`.
- Not run: npm install, prisma generate, full type check, builds, seed, any API request or screen, QR, printing,
  certificate upload, concurrent requests, Docker. See `docs/PHASE4.md` for acceptance tests.

## Phase 3: run where it was written
- Phase 3 migration applied on a PostgreSQL 16 database holding Phase 2 data; constraint checks passed.
- Prisma schema columns matched the database (names, types, lengths, nullability).
- 21 unit tests passed; syntax and local import checks passed.
- Not run: npm install, full type check, builds, seed upgrade, any API request or screen, QR generation,
  printing, uploads, Docker. See `docs/PHASE3.md` for acceptance tests.

## Phase 2: run where it was written
- Both migrations applied in order to an empty PostgreSQL 16 database; constraint and numbering checks passed.
- Prisma schema columns matched the database (names, types, lengths, nullability).
- 16 unit tests passed; syntax and local import checks passed.
- Not run for Phase 2: npm install, full type check, builds, seed upgrade, any API request or screen, uploads, Docker.
  See `docs/PHASE2.md` for the acceptance tests.

# Phase 1 notes

## Already run (in the build environment)
- Migration applied to an empty PostgreSQL 16 database: 8 tables created.
- Database checks: audit UPDATE, DELETE and TRUNCATE blocked; duplicate and upper-case emails,
  invalid status and invalid role blocked; email reusable after soft delete; updated_at trigger works.
- Prisma schema matched the database on 68 columns (name, type, length, nullability).
  This does not replace `prisma validate`, and relations, indexes and defaults were not compared.
- 9 unit tests passed (rules and input validation), using zod 3.25.
- Syntax check of 51 TypeScript files; local imports resolve.
- Strict type check of a subset of backend files and the translations and CSV helpers. An Express type
  stand-in was used for the backend subset.
- CSV quoting and spreadsheet-formula neutralising.

## Not run
`npm install`, `prisma generate`, full type check, builds, the seed script, any API request,
any screen in a browser, email delivery and Docker.

## Acceptance tests (run after install)
| # | Step | Expected |
|---|---|---|
| 1 | Sign in as seed admin | Forced password change, then Home with 4 menu items |
| 2 | Reload the page | Still signed in |
| 3 | Sign out, then use the browser Back button | Login page; no data shown |
| 4 | Enter a wrong password 5 times, then the right one | Refused for 15 minutes with a generic message |
| 5 | Create a Department Head without a department | Rejected |
| 6 | Create a user with an existing email | Rejected with a clear message |
| 7 | Sign in as Department Head | Home, Users, Departments; Users shows own department only; no edit buttons |
| 8 | As Department Head, open /roles | "You do not have access" |
| 9 | As Requester, call GET /api/v1/users with that token | 403 |
| 10 | Deactivate a signed-in user from the admin | Their next action returns them to Login |
| 11 | Try to deactivate or delete yourself | No buttons; API returns 409 |
| 12 | Change a role's permissions | Applies on that user's next request; menu updates after reload |
| 13 | Delete a department that has users | Refused |
| 14 | Forgot password (dev, no SMTP) | Link in backend log; works once only |
| 15 | Keep two tabs open past 15 minutes (localhost or HTTPS) and act in both | Neither is signed out |
| 16 | Switch to Marathi, sign out and sign in | Language kept |
| 17 | GET /api/v1/audit-logs as admin | Entries with user, time, IP, old and new values; no passwords or tokens |
| 18 | At 375 px width | Menu button works; tables scroll inside their card |
