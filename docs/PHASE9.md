# Phase 9: Dashboard, analytics and exports (version 0.11.0)

## Dashboard (home page)
Each part appears only if the user's permissions allow it.

| Part | Shown with | Content |
|---|---|---|
| Test requests | a `requests.view_*` permission | Pending, In progress, Completed, Delayed, Rejected; submitted per month (6 months); delayed list; download of the request register |
| Department chart | `requests.view_all` | All submitted requests by department |
| Test jobs | `jobs.view` | Scheduled, in progress, overdue, own open jobs, submitted and failed this month, result trend |
| Test reports | `reports.view` | Waiting for review, approval, issue |
| Issued reports | `reports.view_issued` | Count of issued reports of visible requests |
| Equipment alerts | `equipment.view` | Calibration (30 days) and maintenance (7 days): overdue and due |

A Department Requester sees their own requests. A Department Head sees their department. Drafts are not counted.

## Meaning of the figures
The request status stops at *Sample received*, so progress is worked out from jobs and reports.

| Figure | Meaning |
|---|---|
| Pending | Waiting for department approval, sent back, or waiting for the sample |
| In progress | Sample received, not completed |
| Completed | A report is issued; no report is unfinished; every test job is submitted or cancelled; each sample with submitted results has an issued report |
| Delayed | Pending or In progress, and the required date has passed (also counted in those two) |
| Rejected | Rejected by the department head |
| Overdue job | Scheduled or in progress after the planned end date |
| Failed test | A **submitted** job with verdict FAIL. A reopened job is not counted until submitted again |
| Turnaround | Calendar days to the **first** issue of each report that is not cancelled. From the latest request submission, and from receipt of the sample |
| On time | First issue on or before the required date of the request |
| Utilization | Test jobs and **test-timer hours** per machine. No percentage: the application does not know a machine's available hours. A timer left running adds hours. A job with several machines counts for each |

Completed does not check that every test asked for in the request text has a job. A sample without any job
does not stop a request from being Completed.

## Reports and analytics (`/analytics`)
Needs `analytics.view` **and** `requests.view_all`. Default roles: Super Admin, Lab Manager, QA Engineer,
Auditor. Period: default is the current month and the eleven before it; maximum 60 months.
Charts: turnaround, result trend, departments, failed tests, engineer workload, equipment hours and jobs.
Each chart has hover details and a table of its figures.

## Exports: Excel, CSV, PDF
| Report | Period is applied to |
|---|---|
| Test request register | latest submission date |
| Requests by department | latest submission date |
| Test job register | planned start date |
| Failed tests | results submission date |
| Engineer workload | submitted results (open work is today's) |
| Equipment utilization | test-timer time and planned dates |
| Turnaround time | first issue date |
| Calibration status | not applied (today's position) |

Departments can export only the request register, limited to the requests they can see (from the dashboard).
- Limits: 5000 rows for Excel and CSV, 1000 for PDF.
- Headings and status words are in English.
- Excel files hold real dates and numbers. Text cannot run as a formula; CSV text starting with `= + - @` gets a leading apostrophe.
- PDF uses the same PDF engine as reports (see `PHASE7.md`).
- Each export is written to the audit log (user, report, format, rows, period, IP address).

## Files
```
backend/
  src/modules/analytics/  analytics.{policy,service,routes,validation}.ts, export.service.ts, table-export.ts   new
  src/{app.ts, config/permissions.ts, docs/openapi.ts}, modules/reports/digital/report-pdf.ts, package.json   changed
  tests/analytics.test.ts new
frontend/
  package.json (adds recharts)
  src/  lib/analytics.ts, components/{ChartCard,Kpi,ExportButtons}.tsx, pages/AnalyticsPage.tsx   new
        pages/HomePage.tsx (now the dashboard), App.tsx, components/Layout.tsx, i18n/translations.ts   changed
```
Excel and CSV files are written without an extra backend library.

## Database
**No migration and no new table.** The seed adds one permission, `analytics.view`. Figures are calculated
when the page is opened.

## API (`/api/v1`, sign-in required)
| Endpoint | Query |
|---|---|
| `GET /dashboard` | |
| `GET /analytics` | `from`, `to` |
| `GET /analytics/export/:dataset` | `format=xlsx\|csv\|pdf`, `from`, `to` |

`dataset`: `requests`, `departments`, `jobs`, `failed`, `workload`, `utilization`, `turnaround`, `calibration`.
**Validation:** dates `YYYY-MM-DD`, real dates between 2000 and 2099; start not after end; at most 60 months;
`dataset` and `format` must be from the lists.

## Upgrade (Windows)
Needs Phase 8B. **One new frontend library (`recharts`), so `npm install` is needed in the frontend.** No `.env` change.
1. Stop both servers (Ctrl+C). Copy the project folder.
2. Back up the database:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase9.dump" testlab
   ```
3. Extract the ZIP into the project folder and replace files.
4. Backend, one command at a time; stop at the first error:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
   Expected: 122 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm install
   npm run build
   npm run dev
   ```
   `npm run build` may warn that a file is larger than 500 kB because of the chart library. This is a warning,
   not an error. Do not run `npm audit fix --force`.
6. Sign out and sign in again (permissions changed).

**Deployment (Docker):** `docker compose up -d --build`, then `docker compose exec backend npm run db:seed`.
**Going back:** restore the project folder copy, then `npm install` in the frontend. The added permission is harmless.

## Acceptance tests
| # | Step | Expected |
|---|---|---|
| 1 | Lab Manager signs in | Dashboard shows requests, jobs, reports, equipment alerts; menu has Reports and analytics |
| 2 | Compare Pending / In progress / Completed with the request list | Matches the meanings above |
| 3 | Department Requester signs in | Only own requests; no lab sections; no analytics menu |
| 4 | Department Head signs in | Only own department |
| 5 | Requester opens `/analytics` directly | "Not allowed" |
| 6 | Lab Engineer signs in | "My open jobs" shown; no analytics menu |
| 7 | Hover a chart bar; open "Show figures as a table" | Same numbers |
| 8 | Change the period and press Apply | Period charts change; open workload does not |
| 9 | Start date after end date | Error message |
| 10 | Export each of the 8 reports to Excel | Opens without a repair message; dates sort as dates |
| 11 | Export CSV with Marathi text | Marathi readable in Excel |
| 12 | Export PDF | Landscape, page numbers, heading repeats on each page |
| 13 | Department Head downloads the request register | Only that department's rows |
| 14 | Count one month's failed jobs by hand | Matches chart and Failed tests export |
| 15 | Marathi language | Screens and chart labels in Marathi (export files stay English) |

## Limitations
- Figures read all records each time. This suits one laboratory; very large histories would need database summaries.
- No scheduled or emailed reports. Charts cannot be downloaded as images.
- Dashboard cards open the full list; they do not filter it.
- Retest and NCR/CAPA figures are absent because that module is not built.
- The audit trail screen comes in Phase 10; export entries are already recorded.

## How this was checked, and what was not
- Checked: 122 unit tests; sample Excel files opened with openpyxl and LibreOffice; a sample table PDF printed
  with Playwright's Chromium (invented data); syntax and local imports; every new text has English and Marathi.
- Type checking was only partial (stand-ins for the libraries; database queries are not type checked).
- **Not run:** `npm install` (including `recharts`), the full type check, the frontend build, the charts and
  screens in a browser, the new database queries with Prisma, Puppeteer export, and Microsoft Excel itself.
  There was no independent code review. Check numbers (steps 2 and 14) and department limits (3, 4, 13).
