# Phase 8A: Review, approval and issue (version 0.9.0)

Notifications come in Phase 8B.

## Workflow
```
Draft -> Under review -> (QA review) -> (Approve) = Approved -> Issue = Issued
           |                              |                        |
           +------- Return for correction-+                        +-> Revise = Under revision
                                                                        -> Under review -> ... -> Issued (issue 2)
```
The table shows who can do what. An issued report can only be
revised or cancelled (withdrawn).

| Action | When | Permission (default roles) | Result |
|---|---|---|---|
| Mark as reviewed | Under review, not yet reviewed | `reports.review` (QA Engineer, Lab Manager) | Waits for approval |
| Approve | Under review and reviewed | `reports.approve` (Lab Manager) | Approved |
| Issue report | Approved | `reports.issue` (Lab Manager) | Issued |
| Return for correction | Under review | `reports.review` or `reports.approve` | Draft, or Under revision |
| Return for correction | Approved | `reports.approve` | Draft, or Under revision |
| Revise issued report | Issued, reason required | `reports.manage_all` (Lab Manager) | Under revision |
| Cancel report | Any state except Cancelled | `reports.manage_all` | Cancelled |

Super Admin has every permission.

**Separate persons.** Review and Approve are refused to anyone who created the report, is its engineer or an
engineer of a linked job, sent it for review, or added any of its revisions. The approver cannot be the
reviewer. This also applies to Super Admin. So at least **three persons** take part: preparer, reviewer,
approver. The person who issues may be the approver.

A returned report loses its review and approval and must be signed again.

## The issued report
- **Digital:** Issue makes a new final PDF from the data of the approved revision. It has no watermark, shows
  *Issued* and the date in the header, and shows the name, role and date of the reviewer and approver, with the
  line "Reviewed and authorized electronically ... No handwritten signature." Names and roles are read when
  the report is issued.
- **Manual:** the files of the approved revision are issued **unchanged**. The application adds no signature,
  stamp or issue date into them. Upload PDF if the department must not get an editable Word or Excel file.
- The issue record (title, conclusion, who signed, file and SHA-256) cannot be changed or deleted. Downloads
  are checked against the SHA-256.

These are application records, not digital signatures in the legal or cryptographic sense. Your Quality
Manager must confirm that they satisfy your quality system. Signing does not ask for the password again.

## Revising an issued report
1. **Revise issued report** with a reason. It is printed on the new issue.
2. Correct the details. To correct results, the linked test job can now be reopened.
3. Add a new revision (generate or upload). This is required.
4. Submit, review, approve and issue. Issue 2 states that it replaces issue 1, with its date and the reason.

During this time the department still sees the last issued copy, marked **Being revised**. It does not see
the title, conclusion or files of the unapproved revision. After **Cancel**, the department sees
**Withdrawn** and your reason, and can no longer download. The laboratory keeps all copies.

## Issued reports (departments)
New menu **Issued reports** (`/issued-reports`), permission `reports.view_issued`.

| User | Sees |
|---|---|
| Department Requester | Reports of their own requests |
| Department Head | Reports of their department's requests |
| Super Admin | All |

Only the latest issue can be downloaded. Copies already downloaded cannot be recalled.

## Files
```
backend/
  prisma/migrations/20261202100000_phase8a_approval_issue/migration.sql   new
  src/modules/reports/ stored-file, issue.service, issued.{policy,service,routes}   new
  src/modules/reports/ reports.{policy,repository,dto,service,routes,validation}.ts,
                       digital/{report-html,report-data,digital.service}.ts   changed
  src/{app.ts, config/permissions.ts, docs/openapi.ts}, prisma/schema.prisma, package.json   changed
  src/modules/{testjobs/jobs,samples/samples}.service.ts   changed
  tests/approval.test.ts new; tests/reports.test.ts changed
frontend/src/  pages/IssuedReportsPage.tsx new;
               App.tsx, components/Layout.tsx, lib/reports.ts,
               pages/{ReportsPage,ReportDetailPage}.tsx, i18n/translations.ts changed
```

## Database
`reports` gets `reviewed_at/by`, `approved_at/by`, `issue_count`, `revision_reason`. New table
`report_issues`. The database also enforces the order of the steps, different reviewer and approver, locked
content outside Draft and Under revision, issue only of the approved revision, unchangeable issue records and
no deletion of issued reports. (The rule that preparers cannot sign is enforced by the application.)
Report approvals are kept in these columns, `report_events` and the audit log; the existing `approvals`
table remains for request approval.

## API (`/api/v1`)
| Endpoint | Body |
|---|---|
| `POST /reports/:id/review`, `POST /reports/:id/approve` | `{comment, version}` |
| `POST /reports/:id/issue` | `{version}` |
| `POST /reports/:id/revise` | `{reason, version}` |
| `GET /reports/:id/issues/:childId` | final PDF of an issue |
| `GET /issued-reports?search=&requestId=&page=&pageSize=` | |
| `GET /issued-reports/:id/files/:childId` | |

**Validation:** comment up to 500 characters, optional. Reasons follow the Phase 6 rule. `version` must match
the present record. A report under revision needs a revision newer than the issued one before Submit.

## Seed
`npm run db:seed` (**required**) adds `reports.approve` and `reports.issue` to Lab Manager,
`reports.view_issued` to Department Requester and Department Head, and all three to Super Admin. You need an
active QA Engineer user for the tests below.

## Upgrade (Windows)
Needs Phase 7. No new library, no `.env` change.
1. Stop both servers (Ctrl+C). Copy the project folder.
2. Back up the database and your upload folder (`backend\storage\uploads` by default):
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase8a.dump" testlab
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
   Expected: migration `20261202100000_phase8a_approval_issue` applied, 103 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Sign out and sign in again (permissions changed).

Docker: `docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.
Going back: restore the project folder copy and the database backup (into an empty database), then
`npm run db:generate`.

## Acceptance tests
Use a test report. An issued report cannot be deleted. Users: Engineer (prepares), QA, Lab Manager, and the
Department Requester who raised the request.

| # | Step | Expected |
|---|---|---|
| 1 | Engineer submits | "Waiting for QA review"; engineer has no sign button |
| 2 | Lab Manager opens before QA review | May review; Approve not shown |
| 3 | QA marks reviewed | "Waiting for approval"; QA has no Approve |
| 4 | Lab Manager approves | Approved; Issue shown |
| 5 | Reopen the linked job | Refused |
| 6 | Issue (digital) | Issued; final PDF without watermark; names, roles and dates correct |
| 7 | Compare the final PDF with the reviewed revision | Same results and details |
| 8 | Requester opens Issued reports | Report listed as Current; download works |
| 9 | User of another department | Not listed |
| 10 | Revise with a reason; change the title | Requester still sees the old title, "Being revised" |
| 11 | Submit without a new revision | Blocked |
| 12 | New revision, submit, review, approve, issue | Issue 2 states it replaces issue 1; requester gets issue 2 |
| 13 | Manual report: complete the same steps | Requester downloads the uploaded files |
| 14 | Cancel an issued test report | Requester sees Withdrawn and the reason; no download |
| 15 | A report you reviewed is returned | Review is cleared |
| 16 | Marathi language | New screens in Marathi |

## Limitations
- No notifications yet (Phase 8B). Users find waiting reports with the status filter on Test reports.
- The test request status does not change when its report is issued.
- NCR/CAPA and retest after a failed test are not built.
- A department cannot see the history of earlier issues.

## How this was checked, and what was not
- Checked: 103 unit tests; all migrations and the report database rules on a temporary PostgreSQL 16;
  database columns against the Prisma schema; syntax and local imports; the issued PDF layout, printed with
  Playwright's Chromium using invented data.
- One Phase 6 test was changed on purpose: a report under revision is now editable.
- Type checking was only partial (with stand-ins for the libraries; database queries are not type checked).
- **Not run:** `npm install`, the full type check, the frontend build, the running API with Prisma, Puppeteer,
  and the screens in a browser. There was no independent code review. Test the department visibility
  (steps 8 to 10) before giving departments access.
