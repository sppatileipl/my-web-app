# Equipment and calibration CSV import (version 0.4.1)

An addition to Phase 4. Manual entry is unchanged.

## Who can use it
New permission `equipment.import`. After `npm run db:seed` only **Super Admin** has it.
Super Admin can grant it to another role on the Roles and permissions page. The page also needs
`equipment.view`. Whoever holds `equipment.import` can create equipment and calibration records
through the import, even without the manual-entry permissions, so grant it with care.

To keep manual calibration entry with Lab Manager only, remove `equipment.calibrate` and
`equipment.maintain` from Lab Engineer on the same page. Lab Manager already has them.

## Files
```
backend/src/modules/equipment/import.rules.ts     CSV reader and row validation (no database)
backend/src/modules/equipment/import.service.ts   preview and save
backend/src/modules/equipment/import.upload.ts    one .csv, 1 MB, kept in memory
backend/src/modules/equipment/equipment.routes.ts        changed
backend/src/modules/equipment/equipment.validation.ts    changed
backend/src/config/permissions.ts, src/docs/openapi.ts   changed
backend/tests/import.test.ts (new), tests/equipment.test.ts, package.json
frontend/src/pages/EquipmentImportPage.tsx        new screen at /equipment/import
frontend/src/pages/EquipmentPage.tsx, App.tsx, i18n/translations.ts   changed
docs/samples/equipment-import-sample.csv          demo data only
```

## Database
No new table or migration. `npm run db:seed` adds the permission and grants it to Super Admin.
It is safe to run again; other changes you made to role permissions are kept.

## API (under /api/v1, Bearer token, permissions equipment.view and equipment.import)
| Method and path | Body | Result |
|---|---|---|
| POST /equipment/import/preview | multipart, one field `file` | totals, per-row errors, `sha256`. Saves nothing |
| POST /equipment/import?sha256=... | the same file | 201 `{equipment, calibrations}` |

Errors: 400 bad file or invalid rows, 403 no permission, 409 the file differs from the preview
or an ID was added meanwhile.

## Columns
All 21 headers must be present (use the template). Order does not matter.

| Column | Rule |
|---|---|
| equipment_id | Required. 2-30: letters, numbers, `. _ -`. Saved in capitals. Must be new |
| name, location | Required, at least 2 characters |
| make, model, serial_number | Required |
| category, range_accuracy, remarks | Optional |
| commissioned_on | Optional date, not in the future |
| calibration_required | Yes or No. Empty means Yes |
| calibration_interval_months | 1-120. Required when calibration is required |
| maintenance_interval_months | Optional, 1-120 |

Calibration columns: leave **all** empty when there is no calibration.

| Column | Rule |
|---|---|
| calibration_date | Required, not in the future |
| next_due_date | Optional if an interval is given (calculated). Must be empty for Fail |
| result | Pass, Limited (or "Pass with limitation"), Fail |
| calibration_type | Internal or External |
| calibrated_by, certificate_number | Required |
| reference_standard | Optional |
| calibration_remarks | Required for Limited and Fail |

Dates: `DD-MM-YYYY`, `DD/MM/YYYY`, `DD.MM.YYYY` (day first) or `YYYY-MM-DD`. A month-first date
such as 03/04/2026 cannot be detected, so check the dates in the preview.
Other field limits are the same as in manual entry.

## Behaviour
- Maximum 500 rows and 1 MB per file; UTF-8 only (Excel: "CSV UTF-8"). Marathi text is supported.
- If one row has an error, nothing is saved. All rows are saved in one database transaction.
- Existing equipment is never changed, including deleted equipment. Import cannot add a new
  calibration to a machine that already exists: use "Record calibration" on its page.
- Only the last calibration per machine. Certificate files are uploaded afterwards on the equipment page.
- Imported machines start as Active. Calibration-due blocking works as for manual entries.
- Each machine and calibration gets an audit record, plus one IMPORT record with file name and SHA-256.

## Excel notes
Before typing, set equipment_id, serial_number and certificate_number columns to Text, so that
leading zeros and long numbers are not changed.

## Sample file
`docs/samples/equipment-import-sample.csv` has six clearly fake machines (IMP-DEMO-01 to 06).
Calculated for 29-11-2026 they are: Valid, Due soon, Overdue, Failed, Not calibrated, Not required.
States change as the date moves. Use it only in a trial database: audit records stay, and the IDs
remain reserved even after the machines are deleted.

## Upgrade (Windows)
Needs Phase 4. No new libraries, no `.env` change.
1. Stop both servers (Ctrl+C).
2. Back up the project folder and the database (use a new file name, so that older backups are kept):
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-import.dump" testlab
   ```
3. Extract the ZIP into `C:\Software_project\TestLab Management System` and replace files.
4. Backend, one command at a time:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
   Expected: 43 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again.

Docker: `docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.
Going back: restore the project folder backup. The unused permission row does no harm.

## Acceptance tests
1. Super Admin sees "Import CSV" on Equipment. Lab Manager and Lab Engineer do not, and
   `/equipment/import` shows "not allowed" to them.
2. Download the template and open it: 21 columns.
3. Choose the sample file: 6 rows, 0 with errors, 4 calibrations. Equipment list is still unchanged.
4. In a copy of the sample, clear one name and change one result to OK. Preview shows both rows
   in red and the Import button is disabled.
5. Import the correct sample. Six machines appear; check each calibration state and the Calibration page.
6. Choose the same file again: all six rows say the ID already exists.
7. Check that the audit_logs table has CREATE rows and one IMPORT row.

## Verification before delivery
- 43 backend unit tests passed (10 of them for the import rules and permission).
- The sample file was checked with the real parser and validator.
- The preview/save service ran against an in-memory stand-in database: no writes on preview,
  wrong file hash refused, re-import refused. Rollback was only simulated by the stand-in.
- Syntax and local imports checked; a partial type check used stand-ins for libraries.
- **Not run:** real PostgreSQL through Prisma, HTTP upload, the screen in a browser,
  full `npm run typecheck`, `npm run build`, Docker. Run the steps and tests above.
