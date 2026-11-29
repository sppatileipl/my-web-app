# Phase 5A: Test master (version 0.5.0)

Phase 5 is delivered in two parts.
- **5A (this one):** test types, standards, methods, templates, parameters, limits, formulas and the verdict engine.
- **5B (next):** test jobs, engineer and equipment assignment with the calibration block, scheduling calendar,
  timer, result entry, uploads and submission for QA review.

## Files
```
backend/prisma/migrations/20261129100000_phase5a_test_master/migration.sql
backend/prisma/schema.prisma, seed.ts, test-master-seed.ts (new)
backend/src/modules/testmaster/
  formula.ts            safe arithmetic parser (never runs text as code)
  evaluation.ts         readings -> calculated values, verdicts, statistics
  testmaster.validation.ts, testmaster.routes.ts
  masters.service.ts    types, standards, methods
  templates.service.ts  draft / active / retired, revisions, copy, try-out
backend/src/app.ts, config/permissions.ts, docs/openapi.ts
backend/tests/evaluation.test.ts, testmaster.test.ts
frontend/src/pages/TestMasterPage.tsx, TemplateDetailPage.tsx, TemplateFormPage.tsx
frontend/src/components/SimpleMaster.tsx, ResultGrid.tsx, TemplateTryOut.tsx, TestMasterBadges.tsx
frontend/src/lib/testmaster.ts, App.tsx, components/Layout.tsx, i18n/translations.ts
```

## Database
New tables: `test_types`, `test_standards`, `test_methods`, `test_templates`, `test_template_parameters`.
BIGSERIAL keys, foreign keys, CHECK constraints, indexes, timestamps. The first four use soft delete.
Parameters of a draft are replaced on each save (old values stay in the audit record). A database trigger
refuses any parameter change when the template is not a draft.
`test_jobs`, `test_parameters`, `test_results` and `result_attachments` come in 5B.

## API (under /api/v1)
| Method and path | Permission |
|---|---|
| GET `/test-types`, `/test-standards`, `/test-methods` | testmaster.view |
| POST, PUT /{id}, DELETE /{id} on those three | testmaster.manage |
| GET `/test-templates`, `/test-templates/{id}` | testmaster.view |
| POST `/test-templates/{id}/evaluate` (try-out, saves nothing) | testmaster.view |
| POST `/test-templates`, PUT and DELETE `/{id}` (drafts only) | testmaster.manage |
| POST `/{id}/activate`, `/{id}/retire`, `/{id}/revisions`, `/{id}/copy` | testmaster.manage |

`/api/docs` lists the bodies (not in production).

**Default rights:** view: Super Admin, Lab Manager, Lab Engineer, QA Engineer, Auditor.
Manage: Super Admin and Lab Manager.

## Template life cycle
Draft (editable) -> Active (frozen) -> Retired. To change an active template, make a new revision.
Activating it retires the previous revision. One draft and one active revision per code.
Copy makes a new code for a variant, such as another cable size.

## Result layouts and parameter kinds
Layouts: **Table** (row per sample, phase or wire), **Checklist** (clause by clause), **Log** (check points of a
long test). Kinds: Number, Calculated, Pass or fail, Observation with verdict, Text.
"Applies to: Whole test" is a single value such as ambient temperature.

## Validation and judging rules
- Key: small letters, numbers, `_`; unique in the template; not a formula function name.
- At most 60 parameters, 200 rows, formula 300 characters, limits with at most 6 decimals, minimum <= maximum.
- Formula: `+ - * / ( )`, `abs sqrt round min max avg`; only numeric parameters listed above it; a whole-test
  value cannot use a per-row value.
- Limits include the limit value itself.
- Entered readings are judged as typed. Calculated values are rounded to the chosen decimal places first,
  so the figure shown is the figure judged. Confirm this rounding rule with your quality procedure.
- `>100` and `<0.01` are accepted. They pass or fail only when the bound settles it; otherwise OBSERVATION.
  They are left out of average, minimum and maximum.
- Any FAIL makes the test FAIL; then OBSERVATION; then PASS; N/A only when nothing else exists.
- Incomplete or invalid data never shows PASS, for a row or for the test. A failure shows at once.
- A typed verdict cannot override a numeric limit.
- Statistics: count, average, minimum, maximum, deviation (average - nominal) and deviation percent.
- Measurement uncertainty is not considered.

## Seed data
Five test types, four standards (numbers and short titles; add the edition yourself), eight methods and
nine **draft** templates. Their layouts and several limits follow your four sample reports.
**Verify every limit against the current standard or product specification before activating.**
Customer names, staff names and report numbers are not copied. Clause texts are short reminders,
not the wording of a standard. The seed skips codes that were ever used.

| Draft | Check before activating |
|---|---|
| SW-ELEC | Product-specific limits (contact resistance, insulation, force 250-400 g). Add rows up to your sample count |
| SW-ENDUR | Cycle counts and any contact resistance limit |
| CBL-ELEC-2.5 | 760 mΩ per 100 m is for the 2.5 sq mm sample; HV duration; copper coefficient 0.00393 |
| CBL-HEAT | Temperature and duration for the cable. Temperature has a nominal value only (no tolerance limit) |
| PWR-HV | Test voltages and duration |
| PWR-VI | No acceptance limits are set. Add them if the specification gives them |
| ACC-TEMPRISE | 50 K is for terminals only; test current and duration for the rating |
| ACC-CREEP | All distances depend on rating |
| ACC-CHECK | Only five example clauses. Add the others |

Your formula used a rounded factor (0.973). The draft uses 1/(1 + 0.00393 x (t - 20)), which is 0.97323 at
27 °C, so results can differ in the second decimal place. This can matter very near a limit: choose one rule.

## Upgrade (Windows)
Needs Phase 4 with the CSV import. No new libraries, no `.env` change.
1. Stop both servers (Ctrl+C).
2. Back up the project folder and the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase5a.dump" testlab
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
   Expected: migration `20261129100000_phase5a_test_master`, nine "Created draft test template" lines, 64 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again. **Test Master** appears in the menu.

Docker: `docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.
Going back: restore the project folder backup and restore the database backup into an empty database.

## Acceptance tests
1. Open ACC-TEMPRISE > Try the template. Ambient 25.70. L: 49.69 / 49.57, N: 50.21 / 50.36,
   E: 48.67 / 49.67. Net rise: 23.99/23.87, 24.51/24.66, 22.97/23.97. Verdict PASS.
2. CBL-ELEC-2.5, keep only the Red row: ambient 27, HV Pass, measured 760 gives 739.65 and PASS.
   Measured 781 gives 760.09 and FAIL.
3. SW-ELEC with one row: insulation `>100` passes. Leave force empty: no PASS is shown, "Incomplete".
   Force 410: FAIL.
4. Change a reading after Calculate: the old result disappears.
5. Edit a draft: formula `abc * 2` is refused with a message on that parameter.
6. Activate a verified template (use a copy such as TRIAL-1 for the trial). Edit disappears.
   New revision creates revision 2; activating it retires revision 1.
7. Lab Engineer can view and try templates, with no New, Edit or Activate buttons.
   Department users do not see Test Master.
8. Methods, standards and types: add, edit, delete an unused one; deleting a used one is refused.

## Verification before delivery
- 64 backend unit tests passed (14 engine, 7 test master). Engine tests use figures like those in your reports.
- Migration and all seed rows applied on a temporary PostgreSQL 16 over earlier tables; constraint and
  trigger checks passed; Prisma schema columns match the database.
- Syntax and local imports checked. A partial type check used stand-ins for libraries.
- **Not run:** Prisma queries and the seed script, HTTP API, screens in a browser, full `npm run typecheck`,
  `npm run build`, Docker. No independent code review.
