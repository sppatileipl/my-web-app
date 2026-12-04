# Phase 8B: Notifications (version 0.10.0)

A bell with the unread count in the page header, and a **Notification center** (`/notifications`, menu
**Notifications**) for every signed-in user. Each person sees only their own notifications. Clicking one marks
it read and opens the record. Texts are shown in English or Marathi.

## Who is told what

"Holders of X" means active users whose role has that permission. In brackets: the default roles.

| Event | Who is told |
|---|---|
| Request needs department approval | Active users of that department with `requests.approve`, except the requester |
| Request reaches the lab (new request) | Holders of `jobs.assign` (Lab Manager) |
| Request approved, rejected or sent back | The requester |
| Test job assigned | The engineer |
| Engineer changed | New engineer: assigned. Old engineer: given to another engineer |
| Test job cancelled or reopened | The engineer |
| Results submitted | Holders of `jobs.assign` |
| Failed test | Holders of `jobs.assign` or `reports.review` (Lab Manager, QA Engineer) |
| Report waiting for review | Holders of `reports.review`, except the preparers |
| Report waiting for approval | Holders of `reports.approve`, except the preparers |
| Report approved, waiting for issue | Holders of `reports.issue` |
| Report returned for correction | The preparers |
| Report issued, being revised, or withdrawn after issue | The requester and users of that department with `requests.view_department`; each also needs `reports.view_issued` |

Rules:
- The person who did the action gets no notification for it.
- Messages to "holders" skip **Super Admin**, unless nobody else can receive them.
- A notification is saved in the same database transaction as the change it reports.
- A department notification opens **Issued reports**, not the laboratory's report screen.

## Due and overdue reminders
The backend checks about 10 seconds after it starts, then every hour. Dates are Indian time.

| Reminder | Starts | Who is told |
|---|---|---|
| Test due | 1 day before the planned end date | The engineer |
| Test overdue | After the planned end date | The engineer and holders of `jobs.assign` |
| Calibration due / overdue | 30 days before / after the due date | Holders of `equipment.calibrate` |
| Maintenance due / overdue | 7 days before / after the due date | Holders of `equipment.maintain` |

Only open test jobs are checked. Retired and deleted equipment is skipped, and calibration reminders are only
for equipment that requires calibration. Each person gets one "due" and one "overdue" message per item and due
date. A new due date reminds again. Old reminders stay in the list after the work is done.

On the first start after the upgrade, reminders for items already due or overdue appear at once. Past
workflow events do not create notifications.

## Files
```
backend/
  prisma/migrations/20261203100000_phase8b_notifications/migration.sql   new
  src/modules/notifications/  notifications.{policy,validation,service,routes}.ts,
                              notify.ts, events.ts, reminders.ts   new
  src/{app.ts, server.ts, docs/openapi.ts}, prisma/schema.prisma, package.json   changed
  src/modules/{requests/requests.service, testjobs/jobs.service, testjobs/work.service,
               reports/reports.service, reports/reports.repository, reports/issue.service}.ts   changed
  tests/notifications.test.ts new
frontend/src/  lib/notifications.ts, components/NotificationBell.tsx, pages/NotificationsPage.tsx   new
               App.tsx, components/Layout.tsx, i18n/translations.ts   changed
```

## Database
New table `notifications`: user, type, parameters (JSON), link, reminder key, `read_at`, timestamps. Each user
can have a reminder key only once. The database accepts only links inside the application. The text is not
stored; the screen builds it from the type and parameters, so it follows the chosen language.

## API (`/api/v1`, sign-in required)
| Endpoint | Result |
|---|---|
| `GET /notifications?unread=true\|false&page=&pageSize=` | Own notifications, newest first |
| `GET /notifications/unread-count` | `{data:{unread}}` |
| `POST /notifications/:id/read` | 204. Another user's notification gives 404 |
| `POST /notifications/read-all` | 204 |

**Validation:** `unread` is `true` or `false` (default `false`); page numbers and `id` must be valid positive
numbers. Users cannot create notifications through the API. Marking as read is not written to the audit log.

## Upgrade (Windows)
Needs Phase 8A. No new library, no `.env` change, no new permission, **no seed needed**.
1. Stop both servers (Ctrl+C). Copy the project folder.
2. Back up the database and your upload folder (`backend\storage\uploads` by default):
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U testlab -h localhost -Fc -f "$env:USERPROFILE\Documents\testlab-before-phase8b.dump" testlab
   ```
3. Extract the ZIP into the project folder and replace files.
4. Backend, one command at a time; stop at the first error:
   ```powershell
   cd "C:\Software_project\TestLab Management System\backend"
   npm run db:generate
   npm run db:migrate
   npm run typecheck
   npm test
   npm run dev
   ```
   Expected: migration `20261203100000_phase8b_notifications` applied, 108 tests passing.
5. Frontend, second window:
   ```powershell
   cd "C:\Software_project\TestLab Management System\frontend"
   npm run build
   npm run dev
   ```

**Deployment (Docker):** `docker compose up -d --build`. The reminders run inside the backend; no separate
scheduler is needed.
**Going back:** restore the project folder copy and the database backup (into an empty database), then
`npm run db:generate`.

## Acceptance tests
Use test data. Sign in as each user to check. The bell updates within about a minute, or on page reload.

| # | Step | Expected |
|---|---|---|
| 1 | Start the backend with an overdue calibration; wait 10 s | Lab users with `equipment.calibrate` get one reminder |
| 2 | Restart the backend | The same reminder does not repeat |
| 3 | Requester submits a request that needs approval | Department Head is told; requester is not |
| 4 | Department Head approves | Requester: approved. Lab Manager: new request |
| 5 | Lab Manager assigns a test job | Engineer is told; click opens the job |
| 6 | Change the engineer | New and old engineer get their different messages |
| 7 | Engineer submits a FAIL result | Lab Manager: submitted and failed. QA: failed |
| 8 | Engineer submits the report for review | QA and Lab Manager are told, unless they prepared it |
| 9 | QA reviews, then Lab Manager approves | Next signer is told at each step. With only one Lab Manager, the "waiting for issue" notice goes to Super Admin |
| 10 | Return a report for correction | Preparers are told |
| 11 | Issue the report | Requester and Department Head are told; click opens Issued reports |
| 12 | Check a user of another department | Gets nothing |
| 13 | Click an unread item | Opens the record; bell count goes down |
| 14 | Mark all as read | Bell has no number |
| 15 | Sign in as a different user | Only that user's list and count |
| 16 | Marathi language | Screen and messages in Marathi |

## Limitations
- In the application only. No email (and no WhatsApp or SMS, as planned).
- No "retest required" notification, because NCR/CAPA and retest are not built.
- The bell checks every minute; there is no instant push.
- Reminders are made only while the backend is running.
- Notifications are not deleted automatically, and users cannot turn types off.

## How this was checked, and what was not
- Checked: 108 unit tests; all migrations and database rules on a temporary PostgreSQL 16; database columns
  against the Prisma schema; syntax and local imports; every notification type has English and Marathi text.
- Type checking was only partial (with stand-ins for the libraries; database queries are not type checked).
- **Not run:** `npm install`, the full type check, the frontend build, the running API with Prisma, the hourly
  reminders against a real database, and the screens in a browser. There was no independent code review.
  Test steps 1 to 4 and 11 to 12 carefully.
