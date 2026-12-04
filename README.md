# TestLab Management System (version 1.5.0)

Report print formats (Internal and NABL): see `docs/REPORT-PRINT-FORMAT.md`.

Test standards CSV import: see `docs/STANDARD-IMPORT.md`.

Product page, CSV product import and product search in test requests: see `docs/PRODUCT-IMPORT.md`.
Global search and "My work": see `docs/SEARCH-MYWORK.md`.
UI polish: grouped menu and cleaner look, see `docs/UI-POLISH.md`.
Phase 10 adds the audit trail screen, settings and deployment: see `docs/PHASE10.md` and `docs/DEPLOYMENT.md`.
Phase 9 adds dashboards, analytics and Excel/CSV/PDF exports: see `docs/PHASE9.md`.
Phase 8B adds in-app notifications and reminders: see `docs/PHASE8B.md`.
Phase 8A adds review, approval and issue of reports: see `docs/PHASE8A.md`.
Phase 7 adds digital PDF reports: see `docs/PHASE7.md`.
Phase 6 adds manual report upload with revisions: see `docs/PHASE6.md`.
Phase 5B adds test jobs, scheduling and result entry: see `docs/PHASE5B.md`.
Phase 5A adds the test master and draft templates: see `docs/PHASE5A.md`.
Phase 4 adds equipment, calibration and maintenance: see `docs/PHASE4.md` and `docs/UPGRADE-PHASE4.md`.
CSV import of equipment and calibration (Super Admin): see `docs/EQUIPMENT-IMPORT.md`.

Phase 3 adds samples, tracking and QR labels: see `docs/PHASE3.md` and `docs/UPGRADE-PHASE3.md`.

Phase 1: authentication, users, roles, departments and audit logging.
Phase 2: customers, products, test requests, attachments, comments and Department Head approval.
Upgrading from Phase 1? Follow `docs/UPGRADE-PHASE2.md`. The Phase 2 status is in `docs/PHASE2.md`.

## Verification status (read first)
| Check | Result |
|---|---|
| SQL migration on PostgreSQL 16, constraints, append-only audit triggers | Run, passed |
| Unit tests: password policy, department scoping, role escalation rules, redaction, seed roles | Run, 5/5 passed |
| Prisma schema columns compared with the migrated database | Run, see docs/TESTING.md |
| TypeScript syntax of all source files | Run, see docs/TESTING.md |
| `npm install`, full type check, builds, API and UI behaviour, Docker | **NOT run** (libraries could not be installed where this was written) |

Treat the first install and build as a test step. No lockfile is included; after your first
successful install, commit both `package-lock.json` files and use `npm ci`.

## Run on Windows without Docker
Needs Node.js 20 or 22 LTS and PostgreSQL 16. Extract to `C:\Software_project\TestLab Management System`.

1. In `psql` as the postgres user:
   ```sql
   CREATE ROLE testlab LOGIN PASSWORD 'ChooseAPassword123';
   CREATE DATABASE testlab OWNER testlab;
   ```
2. Backend (PowerShell):
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   copy .env.example .env      # edit DATABASE_URL, JWT_ACCESS_SECRET, SEED_ADMIN_PASSWORD
   npm install
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
3. Frontend (second terminal):
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm install
   npm run build
   npm run dev
   ```
4. Open http://localhost:5173 and sign in with the seed admin. You must change the password
   on first sign-in. API docs: http://localhost:4000/api/docs (not served in production).

Password rules: 10+ characters with upper case, lower case, number and special character.
If SMTP is not set in development, the reset link prints in the backend terminal.

## Run with Docker
```powershell
copy .env.example .env      # fill in the secrets; set COOKIE_SECURE=false for a localhost trial
docker compose up -d --build
docker compose exec backend npm run db:seed
```
Open http://localhost:8080. To load demo users, set `NODE_ENV=development` and
`SEED_DEMO_PASSWORD`, run `docker compose up -d`, then seed again. Return to production afterwards.

## Production deployment checklist
- Put an HTTPS reverse proxy in front of the `web` service and set `COOKIE_SECURE=true` and an `https://` `APP_URL`.
  HTTPS also enables the browser lock that keeps multiple tabs from signing each other out.
- With that extra proxy, set `TRUST_PROXY=2` and verify that audit rows show real client IPs.
  Do not expose the backend port directly.
- Configure SMTP, or password-reset emails are not sent.
- Clear the `SEED_*` values after the first seed.
- Back up PostgreSQL daily (`pg_dump`) **and the uploads folder** (`backend/storage/uploads`, or the
  `uploads` Docker volume) together, and test a restore.
- Scan uploaded files with the server's antivirus. The app checks type and content signature, not malware.
- The audit triggers block UPDATE, DELETE and TRUNCATE, but a database owner or superuser can
  disable triggers. For stronger immutability, run the app as a separate role that does not own the
  tables and has only INSERT and SELECT on `audit_logs`; run migrations as the owner.
- The login rate limit is held in memory, so it applies per backend instance.

## Documentation
- `docs/PHASE2.md`: test request workflow, endpoints, validation and tests
- `docs/PHASE1.md`: structure, endpoints, pages, validation, permissions, seed data
- `docs/TESTING.md`: what was checked and the manual acceptance tests

## Seed data
Seven roles, role permissions, six departments, one Super Admin and optional demo users.
Phase 4 adds optional demo equipment (`SEED_SAMPLE_EQUIPMENT=true`). Test types are added with their tables in Phase 5.
