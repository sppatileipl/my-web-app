# Global search and "My work" (version 1.2.0)

No database change, migration, seed change, new permission, new library or `.env` change.

## Global search
A box in the top bar (a search button on narrow screens). Type 2 to 60 characters. Up to 5 newest matches per
type are shown (equipment by ID); type more to narrow them. Arrow keys choose, Enter opens, Escape closes.

| Type | Matches on | Shown to |
|---|---|---|
| Test requests | number, project, sample description, product, customer | request view permission, same visibility as the list |
| Samples | code, description, batch, serial numbers, request number | `samples.view`, only of visible requests |
| Test jobs | job number, sample code, test name, engineer | `jobs.view` |
| Test reports | report number, lab reference, ULR, title, sample, request | `reports.view` |
| Issued reports | report, request and sample numbers, issued titles | `reports.view_issued` without `reports.view`, only of visible requests |
| Equipment | ID, name, make, model, serial number, location | `equipment.view` |

An issued report opens the Issued reports page with its number filled in.

## My work
A new menu entry. It lists only non-empty lists, five records each with the full count, and refreshes every minute.

| List | Needs |
|---|---|
| Requests waiting for your approval (own department; Super Admin: all; never your own) | `requests.approve` |
| Requests sent back to you; your drafts | `requests.create` |
| Requests waiting for a sample | `samples.manage` |
| Samples without a test job | `jobs.assign` |
| Your tests to do | `results.enter` |
| Your submitted tests without a report; your draft or revised reports | `reports.prepare` |
| Reports to review / approve (not your own work) | `reports.review` / `reports.approve` |
| Approved reports to issue | `reports.issue` |
| Calibration / maintenance due or overdue (reminder periods from Settings) | `equipment.calibrate` / `equipment.maintain` |

Lists that open a record also need its view permission. The Auditor has no duties, so the page is empty.
Review and approval lists check at most 200 waiting reports; the count then shows `+`.

## API
- `GET /api/v1/search?q=text` → `[{ kind, items: [{ id, ref, title, detail, to }], more }]`
- `GET /api/v1/my-work` → `{ asOf, sections: [{ key, count, atLeast, items: [{ id, ref, title, due, overdue, to }] }] }`

Both need sign-in; each part follows the user's permissions. Validation: `q` is trimmed, 2 to 60 characters.

## Files
- Backend, new: `src/modules/workspace/{workspace.policy,workspace.validation,workspace.routes,search.service,mywork.service}.ts`,
  `tests/workspace.test.ts`. Changed: `src/app.ts`, `src/docs/openapi.ts`, `package.json` (version).
- Frontend, new: `src/components/GlobalSearch.tsx`, `src/pages/MyWorkPage.tsx`, `src/lib/workspace.ts`.
  Changed: `App.tsx`, `components/{Layout.tsx,Icon.tsx,menu.ts}`, `pages/IssuedReportsPage.tsx`,
  `i18n/translations.ts`, `package.json` (version).

## Seed data
Unchanged.

## Upgrade (Windows)
Needs the UI polish update. Copy the project folder first. Stop backend and frontend with Ctrl+C, extract the
ZIP into the project folder and replace files.
```powershell
cd "C:\Software_project\TestLab Management System\backend"
npm test
npm run dev
```
In a second window:
```powershell
cd "C:\Software_project\TestLab Management System\frontend"
npm run build
npm run dev
```
Expected: 137 tests pass. **Production:** build and restart as in `DEPLOYMENT.md` (Docker:
`docker compose up -d --build`). **Going back:** restore the folder copy; the database is unchanged.

## Acceptance tests
| # | Step | Expected |
|---|---|---|
| 1 | Super Admin searches part of a request number | Request, and linked samples and reports; each opens |
| 2 | Search one character | Asked to type at least 2 |
| 3 | Requester searches another department's request number | Nothing found |
| 4 | Requester searches a report that was never issued | Nothing found |
| 5 | Requester opens an issued report from the search | Issued reports page showing it |
| 6 | Search an equipment serial number as Lab Engineer, then as Requester | Found, then nothing |
| 7 | Requester submits a request that needs approval; Head opens My work | It is listed; gone after the decision |
| 8 | Assign a test to an engineer | In the engineer's "Your tests to do"; overdue in red after the planned end |
| 9 | Submit a report for review; open My work as preparer, then QA | Not listed for the preparer; listed for QA |
| 10 | Marathi, and a narrow window | Text in Marathi; search button works |

## How this was checked, and what was not
- Backend unit tests (137), including which lists and search types each role gets.
- The table and field names in the new queries were compared with `schema.prisma` by running the services against
  a recording stand-in for the database, for all seven roles.
- The search box and My work page were tried in Chromium with invented data and stand-ins (React 19, Tailwind 4).
- **Not run:** real Prisma queries or the API, so which records each user actually gets (tests 1 to 9) must be
  checked on your system. Also not run: full type check, the project's frontend build, real devices.
  There was no independent security review.
- Search uses "contains" matching without a special index. That suits the expected data size; check speed as data grows.
