# Phase 6: Manual report upload (version 0.7.0)

## What is added
| Screen | Path | Use |
|---|---|---|
| Test reports | `/reports` | List with search (including your own report number and ULR number), filters, create |
| Report detail | `/reports/:id` | Details, linked jobs and equipment, upload revisions, submit, return, cancel, history |
| Test job and sample pages | | Show the reports that include them |

English and Marathi are included.

## Files
```
backend/
  prisma/migrations/20261130100000_phase6_manual_reports/migration.sql   new
  prisma/schema.prisma                                                   changed
  src/modules/reports/  reports.routes, reports.validation, reports.policy,
                        reports.repository, reports.dto, reports.service, files.service   new
  src/modules/requests/upload.ts          changed (upload limits can be set per screen)
  src/modules/testjobs/jobs.service.ts    changed (reopen and delete guards)
  src/modules/{samples,equipment}/*.service.ts   changed (delete guards)
  src/{app.ts, config/permissions.ts, docs/openapi.ts}, package.json     changed
  tests/reports.test.ts                                                  new
frontend/src/
  lib/reports.ts, components/{ReportForm,ReportRevisions,ReportLinks,ReportStatusBadge}.tsx   new
  pages/{ReportsPage,ReportDetailPage}.tsx                               new
  App.tsx, components/Layout.tsx, pages/{TestJobDetailPage,SampleDetailPage}.tsx,
  i18n/translations.ts                                                   changed
```

## Database
New tables: `report_counters`, `reports`, `report_jobs`, `report_equipment`, `report_versions`,
`report_version_files`, `report_events`. Existing data is not changed.
The database also enforces: report details and links change only in Draft; revisions and their files can
never be changed or deleted; reports are never hard deleted; one laboratory report number per live report.

## API (under `/api/v1/reports`; details in the API documentation)
`GET /`, `GET /form-options`, `GET /sample-jobs/:id`, `GET /:id`, `POST /`, `PUT /:id`,
`POST /:id/versions` (multipart `files`, `changeNote`, `version`), `GET /:id/files/:childId`,
`POST /:id/submit`, `POST /:id/return`, `POST /:id/cancel`, `DELETE /:id`

## Permissions and seed
| Permission | Roles |
|---|---|
| `reports.view` | Super Admin, Lab Manager, Lab Engineer, QA Engineer, Auditor |
| `reports.prepare` | Super Admin, Lab Manager, Lab Engineer |
| `reports.review` (return to draft) | Super Admin, Lab Manager, QA Engineer |
| `reports.manage_all` (edit any, cancel, delete) | Super Admin, Lab Manager |

A Lab Engineer changes only reports they created or are named on. Department users do not see reports yet:
they receive them after a report is issued (Phase 8). `npm run db:seed` adds the permissions.

## How a manual report works
1. **New manual report:** choose the sample, enter title, your own report number, ULR, date, engineer and
   conclusion. Link test jobs if they exist. The application gives its own number `TR-YYYY-NNNN`.
2. **Upload revision 1:** PDF, Word, Excel or scanned image. At most 10 files per revision; each file within
   `MAX_UPLOAD_MB`. The file content must match the extension.
3. **Corrections:** while in Draft, edit the details, or upload revision 2 with a note on what changed.
   Each revision is the complete set of files. Earlier revisions stay available.
4. **Submit for review:** the report is locked.
5. **Return for correction** (QA, Lab Manager) with a reason makes it a Draft again.

The application does not edit the text inside a Word or Excel file. Download it, correct it on your computer
and upload it as a new revision.

## Submit rules
- A file and a conclusion are required.
- All linked jobs must be Submitted.
- The conclusion cannot be Pass or Not applicable if a linked job failed.
- Fail or Observation (in the conclusion or a linked job) needs remarks.
- Failed jobs of the same sample that are left out are shown as a warning and written to the audit log.
- The application does **not** read the uploaded file. The reviewer must check that its text, conclusion and
  annexures match the details entered.

## Other rules
- The report date cannot be in the future.
- A job linked to a report under review cannot be reopened until the report is returned or cancelled.
- A job in a live report, a sample with a report, and equipment named in a report cannot be deleted.
- Only a draft that was never submitted can be deleted (soft delete). Others can be cancelled.
- For equipment added by hand, the certificate current on the report date is recorded when the report is
  saved. A blank certificate means none was recorded by that date.

## Upgrade (Windows)
Needs Phase 5B. No new libraries, no `.env` change.
1. Stop both servers (Ctrl+C). Copy the project folder.
2. Back up the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase6.dump" testlab
   ```
   Uploaded files are in the backend upload folder, not in the database. Back up both together from now on.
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
   Expected: migration `20261130100000_phase6_manual_reports` applied, 87 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again. **Test reports** appears in the menu.

Docker: `docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.
Going back: restore the project folder copy and restore the database backup into an empty database.

## Acceptance tests
Use a test sample and test files first. A saved revision cannot be removed.

| # | Step | Expected |
|---|---|---|
| 1 | New manual report with your own report number | `TR-2026-0001`, Draft |
| 2 | Create another report with the same number | Refused |
| 3 | Before any upload | Submit is not available |
| 4 | Upload a PDF as revision 1 | Listed as Latest; download works |
| 5 | Upload revision 2 without a note | Not accepted |
| 6 | Upload revision 2 with a Word file and a note | Both revisions remain |
| 7 | Rename a `.txt` file to `.pdf` and upload | Refused |
| 8 | Link a failed job and choose Pass | Submit blocked with the reason |
| 9 | Choose Fail, add remarks, submit | Under review; no edit or upload |
| 10 | Reopen the linked job | Refused, naming the report |
| 11 | QA: Return for correction | Draft, reason shown |
| 12 | Another Lab Engineer opens the report | Can view and download only |
| 13 | Auditor | View only |
| 14 | Open the linked job and sample | The report is listed |
| 15 | Try to delete the returned report | No delete button; Cancel is available |
| 16 | Marathi language | New screens show Marathi labels |

## Limitations
- Approve and Issue, notifications and department access come in Phase 8. Reports stop at Under review.
- Digital report generation comes in Phase 7.
- Files are stored on local disk and are not scanned for viruses.
- A file refused by the database after upload is removed; a server crash during upload can leave an unused file.

## How this was checked, and what was not
- Checked: 87 unit tests; all migrations and the report database rules on a temporary PostgreSQL 16;
  database columns against the Prisma schema; syntax and local imports.
- Type checking was only partial (with stand-ins for the libraries; database queries are not type checked).
- **Not run:** `npm install`, the full type check, the frontend build, the running API with Prisma, file upload
  through the API, and the screens in a browser. There was no independent code review. This phase also
  changes the shared upload code, so please upload one file to a test request and one to a test job as well.
