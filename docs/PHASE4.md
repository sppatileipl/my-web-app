# Phase 4: Equipment, calibration and maintenance

## Folder structure (new)
```
backend/prisma/migrations/20261128300000_phase4_equipment/migration.sql
backend/src/modules/equipment/
  equipment.policy.ts        pure rules (unit tested)
  equipment.validation.ts    Zod input schemas
  equipment.dto.ts           API output
  equipment.repository.ts    row lock, history, cached summary
  equipment.service.ts       master, status, QR, availability
  calibrations.service.ts    records, void, certificates
  maintenance.service.ts     schedule, start, complete, cancel
  equipment.routes.ts        routes and permissions
backend/tests/equipment.test.ts
frontend/src/pages/          EquipmentPage, EquipmentDetailPage, CalibrationPage, MaintenancePage
frontend/src/components/     EquipmentForm, EquipmentSelect, EquipmentBadges, CalibrationDialogs, MaintenanceDialogs
frontend/src/lib/equipment.ts
```

## Database
`equipment`, `equipment_calibrations`, `equipment_maintenance`, `equipment_events` (history).
Five columns on `equipment` (last calibration date, result, due date, recalibration pending, maintenance
due date) are derived from the records and recalculated in the same transaction as each change.
Do not edit them by hand.

## Rules
### Calibration state
| State | Meaning | Blocks use |
|---|---|---|
| VALID | due more than 30 days from now | No |
| DUE_SOON | due today or within 30 days | No (until it expires) |
| OVERDUE | due date has passed | Yes |
| NOT_CALIBRATED | no valid record | Yes |
| FAILED | latest calibration failed | Yes |
| RECALIBRATION_REQUIRED | accuracy-affecting maintenance after the last calibration | Yes |
| NOT_REQUIRED | calibration is not required for this item | No |

- A calibration is valid **through** its due date.
- The record with the newest calibration date is in force, whatever the entry order.
- Pass and Pass with limitation need a due date (calculated from the interval if left empty).
  Limitation and Fail need remarks. Fail has no due date.
- "Pass with limitation" does not block use. The engineer must read the limitation.
- Records are never edited or deleted. A wrong one is voided with a reason; the previous one applies again.
- One certificate (PDF, PNG or JPG) per record. To replace it, void the record and enter it again
  (the same certificate number is then allowed).
- Changing the interval does not change existing due dates.
- Turning "Calibration required" off removes the calibration block. It needs `equipment.manage`
  and is written to the equipment history and audit log.

### Equipment status
- ACTIVE and OUT_OF_SERVICE are changed by hand with a reason. RETIRED is final.
- UNDER_MAINTENANCE is set and cleared only by maintenance records.
- Retiring is refused while maintenance is scheduled or in progress.
- Delete is only for a wrong entry with no calibration or maintenance records. The ID stays reserved.
- The equipment ID cannot be changed, because it is printed on the QR label.

### Maintenance
`SCHEDULED -> IN_PROGRESS -> COMPLETED`. Past work can be completed directly from SCHEDULED.
Scheduled and in-progress work can be cancelled with a reason.
- Starting puts the machine UNDER_MAINTENANCE. Cancelling restores the earlier status.
- Only one job can be in progress per machine.
- Completing records the work, who did it, cost, the status afterwards and whether recalibration is needed.
- Returning a machine that was Out of service before the work needs `equipment.manage`.
- Preventive work gets a next due date (entered, or from the interval). The machine's maintenance due
  date is the earliest open preventive booking, otherwise the next date of the latest completed one.

## Preventing use of expired equipment
`assertEquipmentUsable(db, equipmentId, jobEndDate)` locks the machine and refuses it if any block applies
on that date. `GET /equipment/usable?on=YYYY-MM-DD` lists the machines that pass.
**Test jobs do not exist yet.** Phase 5 must call this function when a job is created or rescheduled.
Today the equipment page shows Available or Blocked, with the reason.
Equipment usage history by test job also arrives with Phase 5.

## Permissions (defaults)
| Permission | Super Admin | Lab Manager | Lab Engineer | QA Engineer | Auditor |
|---|---|---|---|---|---|
| equipment.view | Yes | Yes | Yes | Yes | Yes |
| equipment.manage (create, edit, status, delete, void) | Yes | Yes | | | |
| equipment.calibrate | Yes | Yes | Yes | | |
| equipment.maintain | Yes | Yes | Yes | | |

Department Requester and Department Head have no equipment access.

## API (base `/api/v1`)
| Method | Path | Permission |
|---|---|---|
| GET | /equipment, /equipment/alerts, /equipment/usable, /equipment/by-code/:code, /equipment/:id, /equipment/:id/qr | view |
| POST, PUT, DELETE | /equipment, /equipment/:id | manage |
| POST | /equipment/:id/status | manage |
| POST | /equipment/:id/calibrations | calibrate |
| POST | /equipment/:id/calibrations/:recordId/void | manage |
| POST | /equipment/:id/calibrations/:recordId/certificate | calibrate |
| GET | /equipment/:id/calibrations/:recordId/certificate, /calibrations, /maintenance | view |
| POST, PUT | /equipment/:id/maintenance, /equipment/:id/maintenance/:recordId | maintain |
| POST | /equipment/:id/maintenance/:recordId/actions | maintain |

Request bodies are listed at `/api/docs`. All routes also need `view`.

## Frontend
- **Equipment**: list with search, filters, sorting, paging, CSV and ID lookup; create form.
- **Equipment detail**: availability, calibration and maintenance records and actions, history, QR label.
- **Calibration**: counts by state, due list, record register with filters, certificate download, CSV.
- **Maintenance**: preventive due list, register with filters, overdue filter, CSV, scheduling.

Menus and buttons follow permissions; the API checks them again. English and Marathi.

## Validation
ID 2-30 characters (A-Z, 0-9, dot, dash, underscore; saved in upper case). Name, make, model, serial number
and location required. Intervals 1-120 months. Calibration, start, completion and commissioning dates cannot
be in the future. Due date after calibration date and at most 10 years later. Certificate number unique per
machine among valid records. Cost zero or more. Reasons required for status change, void, cancel and delete.
Stale edits are refused (version check); changes to one machine are serialised by a row lock.

## Seed data
Four new permissions and their role grants. Five demo machines are created only when
`SEED_SAMPLE_EQUIPMENT=true` (refused in production). They have no calibration records, so they start Blocked.

## Not in this phase
Automatic due notifications (Phase 8), usage and utilisation (Phases 5 and 9), PDF and Excel export (Phase 9),
maintenance attachments, IoT integration.

## Acceptance tests
| # | Step | Expected |
|---|---|---|
| 1 | Lab Manager creates equipment with a 12-month interval | Not calibrated; Blocked |
| 2 | Create another with the same ID in lower case | Refused |
| 3 | Lab Engineer records a Pass dated today, due date empty, with a PDF | Due date is 12 months ahead; Valid; Available |
| 4 | Download the certificate | File intact |
| 5 | Record a Fail without remarks, then with remarks dated today | First refused; then Failed and Blocked |
| 6 | Lab Manager voids the Fail record | Previous Pass applies again |
| 7 | Record a calibration with an old date whose due date has passed, on a new machine | Overdue; Blocked |
| 8 | Schedule breakdown work and start it | Under maintenance; manual status buttons gone |
| 9 | Schedule and try to start a second job | Refused |
| 10 | Complete the first with "require recalibration" | Blocked: recalibration needed |
| 11 | Record a new calibration | Available again |
| 12 | Take out of service, then as Lab Engineer complete an inspection as Active | Refused |
| 13 | Retire with scheduled work open; cancel it and retry | Refused, then retired with no action buttons |
| 14 | QA Engineer opens Equipment | Can view, no action buttons |
| 15 | Department Requester opens /equipment | No menu; "You do not have access" |
| 16 | Print the QR label and open its link | Only the label prints; link opens the machine |
| 17 | Switch to Marathi on all four pages | Labels in Marathi (saved history notes stay as typed or in English) |
