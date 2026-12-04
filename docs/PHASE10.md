# Phase 10: Audit trail, Settings and deployment (version 1.0.0)

## Audit trail (`/audit`)
Needs `audit.view` (default: Super Admin, Lab Manager, Auditor). It covers all departments.
Filters: user, action, record type, record ID, date range (whole days, Indian time). Details show each field
with old and new value, user, date and time, IP address and browser. Passwords, tokens and secrets are not
recorded. Export: Excel or CSV, at most 5000 entries; values longer than 8000 characters are cut and marked.
The export is recorded in the audit trail. The screen and API are read-only, and the database rejects changes.

## Settings (`/settings`)
- Everyone: language and change password.
- `settings.manage` (default: **Super Admin only**):

| Setting | Limit | Default |
|---|---|---|
| Company name, laboratory name, address | required; 150 / 100 / 300 characters | `.env`, else built-in |
| Format number, amendment | 60 characters, may be empty | `.env`, else empty |
| Disclaimer, decision rule note | required; 1000 characters | `.env`, else built-in |
| Test due reminder | 0 to 30 days | 1 |
| Calibration due reminder | 1 to 180 days | 30 |
| Maintenance due reminder | 1 to 90 days | 7 |

A saved setting replaces the `.env` value. *Return to default* goes back to it. Changes are audited
(an empty value in the entry means the default). The company name is also used on exported PDF tables.
The logo is still the file `backend/assets/report-logo.png`.

**Report texts and revisions:** from this phase a generated revision keeps the texts printed on it, and the
issued PDF uses those. Revisions generated **before** Phase 10 have no stored texts and are issued with the
present settings: compare the issued PDF, or generate a new revision before approval.

Reminder periods affect notifications and dashboard alerts. The status shown on equipment and calibration
screens still uses 30 days.

## Deployment
See `DEPLOYMENT.md`. Added: serving the built frontend from the backend (`SERVE_FRONTEND_DIR`), a Docker
health check, `scripts/backup.ps1`, a start-up warning for insecure cookies in production.

## Files
```
backend/
  prisma/migrations/20261204100000_phase10_settings/migration.sql   new
  src/modules/settings/ settings.{policy,service,routes,validation}.ts   new
  src/modules/audit/audit.policy.ts   new;  audit.{routes,validation}.ts   changed
  src/lib/{static-site,page-request}.ts   new
  src/{app.ts, server.ts, config/env.ts, config/permissions.ts, docs/openapi.ts}   changed
  src/modules/{reports/digital/*, reports/issue.service, analytics/{analytics,export}.service,
               notifications/reminders}   changed
  tests/phase10.test.ts new; prisma/schema.prisma, package.json, .env.example changed
frontend/src/  pages/{AuditPage,SettingsPage}.tsx new; App.tsx, components/Layout.tsx, i18n/translations.ts changed
scripts/backup.ps1 new;  docker-compose.yml changed;  docs/DEPLOYMENT.md new
```

## Database
New table `system_settings` (one row per changed setting).

## API (`/api/v1`)
| Endpoint | Input | Permission |
|---|---|---|
| `GET /audit-logs` | `page, pageSize, sortDir, userId, action, entityType, entityId, from, to` | `audit.view` |
| `GET /audit-logs/options` | | `audit.view` |
| `GET /audit-logs/export` | `format=xlsx\|csv` and the filters | `audit.view` |
| `GET /settings` | | `settings.manage` |
| `PATCH /settings` | `{values: {"report.labName": "...", "reminders.testDueDays": 2}}`; `null` = default | `settings.manage` |

**Validation:** dates `YYYY-MM-DD`; IDs positive numbers; 1 to 20 known setting keys; limits as in the table
above; all values are checked before any is saved.
**Seed:** `npm run db:seed` (**required**) adds `settings.manage` to Super Admin.

## Upgrade (Windows)
Needs Phase 9. No new library.
1. Stop both servers. Copy the project folder.
2. Back up:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase10.dump" testlab
   ```
   Also copy `backend\storage\uploads`.
3. Extract the ZIP into the project folder and replace files.
4. Backend, one command at a time; stop at the first error:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
   Expected: migration `20261204100000_phase10_settings` applied, 130 tests passing.
5. Frontend: `npm run build`, then `npm run dev`.
6. Sign out and sign in again.

**Going back:** restore the project folder copy and the database backup (into an empty database), then
`npm run db:generate`.

## Acceptance tests
| # | Step | Expected |
|---|---|---|
| 1 | Super Admin opens Audit trail | Newest entries first |
| 2 | Filter by today's date | Includes today's entries until now |
| 3 | Edit a user, then view the entry | Old and new values; no password |
| 4 | Export Excel and CSV | Files open; the export appears in the trail |
| 5 | Department Requester opens `/audit` | Not allowed; no menu entry |
| 6 | Requester opens Settings | Only own preferences |
| 7 | Super Admin changes the laboratory name; preview a digital report | New name printed; audit entry made |
| 8 | Empty a required text; enter 0 calibration days | Refused |
| 9 | Return to default | Default value shown |
| 10 | Generate a revision, change the disclaimer, approve and issue | Issued PDF has the **old** disclaimer |
| 11 | Set calibration reminder to 60 days; reload the dashboard | Alerts include machines due within 60 days |
| 12 | Marathi language | New screens in Marathi |
| 13 | `npm run build` in both folders, production settings, `npm start` | Application works on port 4000; refreshing `/requests` works |
| 14 | Run `scripts\backup.ps1`; restore into a spare database | Data and files open |

## Limitations
- Central document repository (SOPs, drawings, datasheets, standards with version control) and top global
  search are in the project requirements but are **not built**. NCR/CAPA is left out at present.
- The audit trail covers actions the application records. It is not a record of every database change.
- Settings do not include logo upload, e-mail server or number formats.

## How this was checked, and what was not
- Checked: 130 unit tests; all migrations, the settings table rules and audit-table protection on a temporary
  PostgreSQL 16; columns against the Prisma schema; syntax and local imports; English and Marathi texts.
- Type checking was only partial (stand-ins for the libraries; database queries are not type checked).
- **Not run:** `npm install`, the full type check, frontend build, running API with Prisma, screens in a
  browser, production start with `SERVE_FRONTEND_DIR`, Docker, and `backup.ps1` (PowerShell was not
  available). There was no independent code or security review.

## Before the application goes into real use
Run the acceptance tests of every phase once more together, test each role with its own user, practise a
restore, and have your IT team review the deployment.
