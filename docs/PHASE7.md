# Phase 7: Digital PDF reports (version 0.8.0)

## What is added
A report is now either **Manual** (you upload files, Phase 6) or **Digital** (the application makes the
PDF from submitted test jobs). The kind is chosen when the report is created and cannot be changed.

| Screen | Change |
|---|---|
| Test reports `/reports` | **New report** asks for the kind; the list shows it |
| Report form | Digital reports: customer, product code, product group, specification, environmental conditions, statement of conformity, photographs |
| Report detail `/reports/:id` | **Preview PDF**, **Generate PDF**, warning when the data is newer than the PDF |

## The PDF
- Header on every page: logo, laboratory, company, address, ULR number, your report number, the system
  number, revision, report date, and **Not issued**.
- First page: details table, specification, summary of results with annexure numbers, overall conclusion,
  equipment with calibration certificate and validity.
- One annexure for each linked job, numbered automatically in the order the jobs were created:
  method, standard, dates, requirements, observations (wide tables are split), summary of readings, check
  points, photographs, remarks and result.
- End: decision rule, signature table, `*** End of Report ***`.
- Footer on every page: disclaimer, optional format and amendment number, `Page X of Y`.
- Every page carries the watermark **NOT APPROVED**. *Tested by* shows the engineers of the jobs.
  *Reviewed by* and *Authorized by* show **Pending**. These change in Phase 8.

## What is filled automatically
| Item | Source | Can you type your own? |
|---|---|---|
| Customer | Request customer name, else the requesting department | Yes |
| Product code | Product master | Yes |
| Description, quantity, batch, serial numbers, receipt date | Sample | No |
| Request number and project | Test request | No |
| Test method, standard, discipline, dates, results, verdicts | Test jobs and test master | No |
| Equipment and certificates | Test jobs, plus equipment added on the report | No |
| Statement of conformity | Standard sentence from the conclusion | Yes |
| Product group, specification, environmental conditions | Not stored elsewhere | Yes |

To correct an automatic value, correct it at its source (for results: reopen the test job, correct, submit
again), then generate a new revision. The generated PDF itself cannot be edited.

## How to make a digital report
1. Finish and **submit** the test jobs of the sample.
2. **New report** → kind **Digital** → sample → title, engineer, date, conclusion → tick the jobs → fill the
   printed details → Save.
3. **Preview PDF** downloads a copy without saving it.
4. **Generate PDF** saves revision 1. For revision 2 and later, say what changed.
5. **Submit for review**.

Submit is blocked when no PDF exists, when no job is linked, or when anything printed changed after the
latest PDF. The Phase 6 submit rules also apply. To change a report under review, it must first be returned.

## Revisions
Each generated revision keeps the PDF, its SHA-256, the data it was made from and a fingerprint of that
data. The database does not allow them to be changed or deleted. Earlier revisions stay downloadable and
keep their own revision number in the header.

## Files
```
backend/
  prisma/migrations/20261201100000_phase7_digital_reports/migration.sql   new
  assets/report-logo.png                                                  new
  src/modules/reports/digital/  report-types, report-data, report-rules,
                                report-html, report-pdf, digital.service   new
  src/modules/reports/ reports.{policy,validation,repository,dto,service,routes}.ts   changed
  src/{config/env.ts, docs/openapi.ts}, prisma/schema.prisma, package.json, Dockerfile, .env.example   changed
  tests/digital-report.test.ts, tests/digital-report.fixture.ts           new
frontend/src/  lib/reports.ts, components/{ReportForm,ReportRevisions}.tsx,
               pages/{ReportsPage,ReportDetailPage}.tsx, i18n/translations.ts   changed
```

## Database
`reports` gets `customer_details`, `product_code`, `product_group`, `specification`, `environment`,
`statement`, `include_photos`. `report_versions` gets `data_hash` and `data_snapshot`. The report trigger now
also locks these fields outside Draft and forbids changing the kind. Existing reports stay Manual.

## API and validation
| Endpoint | Use | Permission |
|---|---|---|
| `GET /api/v1/reports/:id/preview` | PDF of a digital draft, not saved | `reports.prepare` |
| `POST /api/v1/reports/:id/generate` `{changeNote, version}` | New revision | `reports.prepare` |
| `POST /api/v1/reports` | Now accepts `source`: `MANUAL` (default) or `DIGITAL` | `reports.prepare` |

- Both need a Draft digital report that you may change, and all linked jobs Submitted.
- Maximum lengths: customer 1000, product code 100, group 150, specification 3000, environment 500,
  statement 2000, change note 500 characters.
- A change note of at least 3 characters is required from revision 2.
- Photographs: PNG or JPEG uploaded to the jobs as photos; at most 40 and 30 MB. Each is checked against its
  stored SHA-256.
- File upload to a digital report is refused.

**Seed data:** no new permissions or seed records. Running `npm run db:seed` is harmless.

## Fixed report text (optional settings in `backend/.env`)
`REPORT_COMPANY_NAME`, `REPORT_LAB_NAME`, `REPORT_ADDRESS`, `REPORT_FORMAT_NO`, `REPORT_AMENDMENT`,
`REPORT_DISCLAIMER`, `REPORT_DECISION_RULE`. Defaults are in `src/config/env.ts`. Restart the backend after
a change; unsubmitted reports then need a new preview or revision to show it (the change alone does not mark
them outdated).

**Your Quality Manager should check before real use:**
- Address, disclaimer and decision rule were copied from your sample report. The disclaimer states that
  samples are kept for 2 years.
- Format number and amendment are blank. This layout is not your controlled format; set them only after it
  is approved as one.
- No accreditation (NABL) symbol is printed.
- The logo is a small image (159 × 160). For sharper print, replace `backend/assets/report-logo.png` with a
  larger PNG of the same name.
- With Docker, only `REPORT_FORMAT_NO` and `REPORT_AMENDMENT` are passed through. Add others under
  `backend.environment` in `docker-compose.yml` if needed.

## PDF engine
The PDF is made by Puppeteer with a headless Chrome. `npm install` normally downloads that browser
(a large download). If preview or generate fails, read the reason in the backend window.

**"Could not find Chrome"** (the download did not run). In `backend`:
```powershell
npx puppeteer browsers install chrome
```
**The download is blocked** (company network): use installed Chrome or Edge. Add one line to `backend\.env`,
with the path that exists on your computer, then restart the backend:
```
PDF_BROWSER_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
```
```
PDF_BROWSER_PATH=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
```
If `npm install` itself stops while downloading the browser:
```powershell
$env:PUPPETEER_SKIP_DOWNLOAD="true"
npm install
```
then set `PDF_BROWSER_PATH` as above.

`PDF_BROWSER_NO_SANDBOX=true` is only for the supplied Docker container. Leave it unset on Windows.
Report pages run with scripts disabled and cannot load anything from the network.

## Upgrade (Windows)
Needs Phase 6. **One new library (Puppeteer), so `npm install` is needed.** No required `.env` change.

1. Stop both servers (Ctrl+C). Copy the project folder.
2. Back up the database, and also copy `backend\storage\uploads` (or your upload folder):
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase7.dump" testlab
   ```
3. Extract the ZIP into the project folder and replace files.
4. Backend, one command at a time; stop at the first error:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm install
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm run typecheck
   npm test
   npm run dev
   ```
   Expected: migration `20261201100000_phase7_digital_reports` applied, 95 tests passing.
   Do not run `npm audit fix --force`.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```
6. Reload the browser.

Docker: `docker compose up -d --build`.
Going back: restore the project folder copy and the database backup (into an empty database), then run
`npm install` and `npm run db:generate` in `backend`.

## Acceptance tests
Use a test sample. A saved revision cannot be removed.

| # | Step | Expected |
|---|---|---|
| 1 | New report, Digital, with a submitted job | Draft; no upload box; Preview and Generate shown |
| 2 | Preview | PDF opens; header, footer, page numbers, watermark; no revision saved |
| 3 | Compare every value with the job and sample screens | Same values, verdicts and certificates |
| 4 | Before Generate | Submit blocked: generate the PDF first |
| 5 | Generate | Revision 1 listed; download works |
| 6 | Change the specification | Warning; Submit blocked |
| 7 | Generate without a note, then with a note | Refused, then revision 2; revision 1 remains |
| 8 | Report with a job that is not submitted: Preview | Refused, naming the job |
| 9 | Two jobs, one failed, conclusion Fail with remarks | Two annexures; Fail shown in red |
| 10 | A job with many readings and columns | Table splits; headings repeat; nothing cut off |
| 11 | Tick photographs for a job with a JPEG or PNG photo | Photo printed in its annexure |
| 12 | Marathi text in remarks | Prints readably |
| 13 | Submit | Under review; no edit, preview or generate |
| 14 | Auditor | Can download revisions only |
| 15 | Open an old manual report | Upload works as before |

## Limitations
- Approve, Issue, signatures, a PDF without watermark, notifications and department access come in Phase 8.
- One layout for all tests. It follows the order of your sample report but is not a copy of it. There are no
  per-test drawings, graphs or special table designs.
- Report text is in English. Field values are printed as typed.
- Your own statement of conformity is not compared with the results. The reviewer must check it.
- Only one PDF is made at a time; others wait.

## How this was checked, and what was not
- Checked: 95 unit tests; all migrations and the new database rules on a temporary PostgreSQL 16; database
  columns against the Prisma schema; syntax and local imports. The report HTML, header and footer were
  printed with Playwright's Chromium using invented data, and the pages were inspected.
- Type checking was only partial (with stand-ins for the libraries; database queries are not type checked).
- **Not run:** `npm install`, **Puppeteer itself**, the full type check, the frontend build, the running API
  with Prisma, photographs and Marathi text in a PDF, and the screens in a browser. There was no independent
  code review.
