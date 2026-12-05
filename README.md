# TestLab Management System (version 1.5.1)

Laboratory management for test requests, samples, equipment and calibration, test jobs,
results, and report review, approval and issue (Internal and NABL formats).
Backend: Node.js, Express, Prisma, PostgreSQL. Frontend: React, Vite, Tailwind.

## Verification status
| Check | Result |
|---|---|
| Backend type check (`npm run typecheck`) | Passed (4 Dec 2026) |
| Frontend type check (`npx tsc --noEmit`) | Passed (4 Dec 2026) |
| Backend unit tests (`npm test`) | 171/171 passed (5 Dec 2026) |
| SQL migrations on PostgreSQL 16, constraints, append-only audit triggers | Passed, see docs/TESTING.md |
| Frontend lint and unit tests (`npm run lint`, `npm test`) | Clean, 21/21 passed (4 Dec 2026) |
| Stored file check (`npm run verify:files` in backend) | 15/15 files match (4 Dec 2026) |

GitHub Actions (`.github/workflows/ci.yml`) runs the type checks, lint, tests, builds and all database
migrations on every push and pull request.

Both `package-lock.json` files are committed; use `npm ci` for repeatable installs.

## Documentation
| Area | Docs |
|---|---|
| Phase 1: authentication, users, roles, departments, audit logging | `docs/PHASE1.md` |
| Phase 2: customers, products, test requests, attachments, approval | `docs/PHASE2.md`, `docs/UPGRADE-PHASE2.md` |
| Phase 3: samples, tracking, QR labels | `docs/PHASE3.md`, `docs/UPGRADE-PHASE3.md` |
| Phase 4: equipment, calibration, maintenance | `docs/PHASE4.md`, `docs/UPGRADE-PHASE4.md`, `docs/EQUIPMENT-IMPORT.md` |
| Phase 5A/5B: test master, templates, test jobs, result entry | `docs/PHASE5A.md`, `docs/PHASE5B.md`, `docs/TEST-PLAN.md` |
| Phase 6/7: manual report upload, digital PDF reports | `docs/PHASE6.md`, `docs/PHASE7.md`, `docs/REPORT-PRINT-FORMAT.md` |
| Phase 8A/8B: report review, approval and issue; notifications | `docs/PHASE8A.md`, `docs/PHASE8B.md` |
| Phase 9: dashboards, analytics, Excel/CSV/PDF exports | `docs/PHASE9.md` |
| Phase 10: audit trail screen, settings, deployment | `docs/PHASE10.md`, `docs/DEPLOYMENT.md` |
| Imports: products, test standards | `docs/PRODUCT-IMPORT.md`, `docs/STANDARD-IMPORT.md` |
| Global search, "My work", workflow, UI | `docs/SEARCH-MYWORK.md`, `docs/WORKFLOW-CHANGE.md`, `docs/FASTER-WORKFLOW.md`, `docs/UI-POLISH.md` |

## Run on Windows without Docker
Needs Node.js 22.12 or newer (22 or 24 LTS) and PostgreSQL 16. Extract to `C:\Software_project\TestLab Management System`.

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
