# Phase 5B: Test jobs, scheduling and result entry (version 0.6.0)

## What is added
| Screen | Menu / path | Use |
|---|---|---|
| Test jobs | `/test-jobs` | List, search, filters (status, verdict, my jobs, overdue), create a job |
| Test schedule | `/schedule` | Month calendar with engineer and equipment filters |
| Job / result entry | `/test-jobs/:id` | Timer, readings, calculations, verdict, check points, files, submit, history |
| Equipment detail | `/equipment/:id` | Now shows the test jobs that used the machine |

Both languages (English, Marathi) are included.

## Files
```
backend/
  prisma/migrations/20261129200000_phase5b_test_jobs/migration.sql   new
  prisma/schema.prisma                                               changed
  src/modules/testjobs/  jobs.routes, jobs.validation, jobs.policy,
                         jobs.repository, jobs.dto, jobs.service,
                         work.service, files.service                 new
  src/{app.ts, config/permissions.ts, docs/openapi.ts}               changed
  src/modules/{samples,equipment}/*.service.ts                       changed (delete/return/retire guards)
  tests/testjobs.test.ts                                             new
  package.json                                                       changed
frontend/src/
  lib/testjobs.ts, components/{JobBadges,JobForm,JobResults,JobRecords,EquipmentUsage}.tsx   new
  pages/{TestJobsPage,SchedulePage,TestJobDetailPage}.tsx            new
  App.tsx, components/Layout.tsx, pages/EquipmentDetailPage.tsx, i18n/translations.ts        changed
```

## Database
New tables: `test_job_counters`, `test_jobs`, `test_job_equipment`, `test_parameters`, `test_results`,
`test_job_logs`, `test_job_time_entries`, `result_attachments`, `test_job_events`.
Existing data is not changed. The database itself enforces:
- the job's copy of the template parameters cannot be changed;
- readings can be changed only while the job is In progress, and are never hard deleted;
- only one running timer per job.

## API (under `/api/v1/test-jobs`; details in the API documentation)
`GET /`, `GET /calendar`, `GET /engineers`, `GET /form-options`, `GET /conflicts`, `GET /:id`, `POST /`,
`PUT /:id`, `POST /:id/cancel`, `POST /:id/reopen`, `DELETE /:id`, `POST /:id/timer`, `PUT /:id/results`,
`POST /:id/submit`, `POST /:id/logs`, `DELETE /:id/logs/:childId`, `POST /:id/attachments`,
`GET|DELETE /:id/attachments/:childId`

## Permissions and seed
| Permission | Roles |
|---|---|
| `jobs.view` | Super Admin, Lab Manager, Lab Engineer, QA Engineer, Auditor |
| `jobs.assign` | Super Admin, Lab Manager |
| `results.enter` | Super Admin, Lab Manager, Lab Engineer |

A Lab Engineer can enter results only on jobs assigned to them. A person with `jobs.assign` and
`results.enter` can step in on any job. `npm run db:seed` adds the new permissions; there is no new sample data.

## Rules and validation
- A job needs a **Received or In storage** sample, an **Active** template and an engineer who may enter results.
- Equipment (at most 10) must be usable, with calibration valid up to the planned end date, where calibration is required.
- The planned end cannot be in the past or before the start; a job is at most 365 days.
- Overlapping engineer or equipment dates give a warning only.
- The test starts with **Start test**. Calibration is checked again at each start. If it lapses during the
  test, the job is flagged and a Pass verdict becomes Observation.
- The server calculates all values and verdicts. Save a draft to see them.
- Submit needs: stopped timer, all required values, no invalid values, and remarks for Fail or Observation.
- A Not OK check point turns a Pass verdict into Observation.
- After submission nothing can be edited. Until Phase 8, the Lab Manager can **Reopen** with a reason.
- Only a job that was never started can be deleted (soft delete); a started job can be cancelled.
- A sample with an open job cannot be rejected, returned or disposed; a sample with any job cannot be deleted.
  Equipment with an open job cannot be retired; equipment used in a job cannot be deleted.
- Files: at most 30 per job, with the same type and size limits as request attachments.
- Changes are written to the audit log, with old and new readings.

## Upgrade (Windows)
Needs Phase 5A. No new libraries, no `.env` change.
1. Stop both servers (Ctrl+C).
2. Back up the project folder and the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase5b.dump" testlab
   ```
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
   Expected: migration `20261129200000_phase5b_test_jobs` applied, 75 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again. **Test jobs** and **Test schedule** appear in the menu.

Docker: `docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.
Going back: restore the project folder backup and restore the database backup into an empty database.

## Before the first job
1. **Test master:** open one template, check its limits with the Technical Manager, then activate it.
   The seeded templates are drafts.
2. **Equipment:** the machine must be Active, with a valid calibration record if calibration is required.
3. **Samples:** at least one sample must be Received or In storage.
4. **Users:** an active user with the Lab Engineer role.

## Acceptance tests
| # | Step | Expected |
|---|---|---|
| 1 | Lab Manager: New test job | Number `TJ-2026-0001`, status Scheduled |
| 2 | Choose equipment whose calibration ends before the planned end | It is not offered |
| 3 | Create a second job with the same engineer and dates | Overlap warning; saving still works |
| 4 | Test schedule | Job shows on each planned day; filters work |
| 5 | Another engineer opens the job | View only |
| 6 | Assigned engineer: Start test | Status In progress, timer running |
| 7 | Enter some readings, Save draft, reload the page | Readings and calculations remain |
| 8 | Enter a value outside the limit and save | Row and job show Fail |
| 9 | Submit with the timer running, or values missing | Submit is hidden while running; missing values are refused |
| 10 | Stop timer, add remarks, save, Submit | Status Submitted; no editing |
| 11 | Lab Manager: Reopen with a reason | In progress again; history shows the reason |
| 12 | Add a Not OK check point to a passing job | Verdict becomes Observation |
| 13 | Upload a photo and a CSV, download both | Files download; a disallowed type is refused |
| 14 | Open the equipment used | Job is listed in its test job history |
| 15 | Try to return the sample of an open job | Refused with a message |
| 16 | Auditor opens a job | View only |
| 17 | Switch to Marathi | New screens show Marathi labels |

## Limitations
- Request and sample status are not changed automatically by a job.
- QA review, approval and notifications come in Phase 8; reports in Phases 6 and 7; NCR/CAPA and the retest
  workflow later.
- Deactivating an engineer who has open jobs is not blocked. Reassign those jobs.

## How this was checked, and what was not
- Checked: 75 unit tests (rules, validation, calculations); all migrations and the new database rules on a
  temporary PostgreSQL 16; database columns against the Prisma schema; syntax and local imports.
- Type checking was only partial (with stand-ins for the libraries).
- **Not run:** `npm install`, the full type check, the frontend build, the running API with Prisma, and the
  screens in a browser. There was no independent code review. Steps 4, 5 and the acceptance tests are
  therefore the first full run; send the exact error text if a step fails.
