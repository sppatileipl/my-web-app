# Phase 2: Test requests

## Database
Migration `backend/prisma/migrations/20261128100000_phase2_test_requests/migration.sql` adds
customers, products, test_requests, request_attachments, comments, approvals, plus
request_counters (numbering) and request_status_history. History and approvals are never edited by the API.

## Workflow
| From | Action | To | Who |
|---|---|---|---|
| DRAFT, SENT_BACK | submit | PENDING_APPROVAL, or SUBMITTED_TO_LAB if the department needs no approval | author |
| PENDING_APPROVAL | approve | SUBMITTED_TO_LAB | approver of that department, or Super Admin; never the author |
| PENDING_APPROVAL | send_back (reason) | SENT_BACK | same |
| PENDING_APPROVAL | reject (reason) | REJECTED (final) | same |
| DRAFT, PENDING_APPROVAL, SENT_BACK, SUBMITTED_TO_LAB | cancel (reason) | CANCELLED (final) | author or Super Admin |

- Request numbers (`TL-YYYY-NNNN`) are assigned when the draft is created, using the India calendar year.
  Deleted drafts keep their number, so gaps are normal.
- Only drafts and sent-back requests can be edited, including attachments. Only drafts can be deleted (soft delete).
- Submission is refused if approval is required and no other active user in the department can approve.
- A version number stops two people overwriting or approving different versions.
- Phase 3 will add sample receipt statuses and restrict cancellation once a sample is received.

## Visibility
Drafts: author and Super Admin only. After that: the author; users with `requests.view_department`
for their department; users with `requests.view_all` (Lab Manager, Engineer, QA, Auditor).
Out-of-scope records return 404. The lab roles can see pending and rejected requests too.

## New permissions (defaults)
| Role | Added |
|---|---|
| Super Admin | all |
| Lab Manager | requests.view_all, requests.comment, masters.view, masters.manage |
| Lab Engineer, QA Engineer | requests.view_all, requests.comment, masters.view |
| Department Requester | requests.view_own, requests.create, requests.comment, masters.view |
| Department Head | requests.view_department, requests.create, requests.approve, requests.comment, masters.view |
| Auditor | requests.view_all, masters.view |

## API (base `/api/v1`)
| Method | Path |
|---|---|
| GET, POST | /test-requests |
| GET | /test-requests/options |
| GET, PUT, DELETE | /test-requests/:id |
| POST | /test-requests/:id/actions, /comments, /attachments |
| GET, DELETE | /test-requests/:id/attachments/:attachmentId |
| GET, POST | /customers, /products |
| PATCH, DELETE | /customers/:id, /products/:id |

## Frontend pages
Request list (search, status, priority, department, date and quick filters, sorting, paging, CSV),
new and edit form, detail (actions, attachments, comments, history), customers and products.
In-app notifications arrive in Phase 8; until then approvers use "Waiting for my approval".

## Validation
| Input | Rule |
|---|---|
| Project name | 2 to 160 characters |
| Product | required, active |
| Customer | optional, active |
| Sample description / quantity | 3 to 500 characters / whole number 1 to 100000 |
| Tests required | 3 to 2000 characters |
| Required date | valid date, not in the past when saved or submitted |
| Reason | at least 3 characters for reject, send back and cancel |
| Files | pdf, doc, docx, xls, xlsx, csv, png, jpg; content signature must match; 10 MB each (MAX_UPLOAD_MB); 5 per upload; 10 per request |
| Master code | unique ignoring case; letters, numbers, - _ . / |

The signature check cannot tell a .docx or .xlsx from another ZIP file, and csv is only checked to be text.
Files are stored under random names and always served as downloads.
If you raise MAX_UPLOAD_MB above 11, raise `client_max_body_size` in nginx too.

## Seed data
New permissions and role grants only. Customers and products are your company's data, so add them
on the Customers and Products page.

## New or changed folders
`backend/src/modules/requests/` (policy, validation, file rules, upload, DTO, service, controller, routes),
`backend/src/modules/masters/`, `backend/tests/requests.test.ts`,
`frontend/src/pages/{RequestsPage,RequestFormPage,RequestDetailPage,MastersPage}.tsx`,
`frontend/src/components/RequestBadges.tsx`, `frontend/src/lib/requests.ts`.

## Acceptance tests
Setup: add a product and a customer; create a Department Requester and a Department Head in one department.

| # | Step | Expected |
|---|---|---|
| 1 | Requester creates a request with a PDF | Draft numbered TL-2026-0001; file listed |
| 2 | Head looks for the draft | Not visible |
| 3 | Requester submits | Pending approval; edit and upload buttons disappear |
| 4 | Head opens "Waiting for my approval" and sends it back with a reason | Sent back; reason in history |
| 5 | Requester edits and resubmits; Head approves | Submitted to lab |
| 6 | Head creates and submits their own request with no second approver | Clear message; stays draft |
| 7 | A requester in another department opens the request URL | "Test request not found" |
| 8 | Upload a text file renamed to .pdf; then an .exe | Both refused |
| 9 | Download an attachment, including one with a Marathi name | Same file and name |
| 10 | Edit in two tabs and save both | Second save is refused |
| 11 | Auditor opens a submitted request | Read-only; no comment box |
| 12 | Past required date | Refused |
| 13 | Export CSV with a filter | Contains all filtered rows |
| 14 | Delete a department that has an open or approved request | Refused |
