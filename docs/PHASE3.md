# Phase 3: Samples and QR

## Database
Migration `backend/prisma/migrations/20261128200000_phase3_samples/migration.sql` adds samples,
sample_attachments, sample_events (tracking, return and disposal records) and sample_counters.
It also adds the request status SAMPLE_RECEIVED.

## Lifecycle
| Action | From | To | Required |
|---|---|---|---|
| register | request in SUBMITTED_TO_LAB or SAMPLE_RECEIVED | RECEIVED, or IN_STORAGE if a location is given | sample details |
| store / move | RECEIVED / IN_STORAGE | IN_STORAGE | location |
| hold | RECEIVED, IN_STORAGE | ON_HOLD | reason |
| release | ON_HOLD | IN_STORAGE if it has a location, else RECEIVED | |
| reject | RECEIVED, ON_HOLD | REJECTED | reason |
| return | RECEIVED, IN_STORAGE, ON_HOLD, REJECTED | RETURNED | handed to |
| dispose | RECEIVED, IN_STORAGE, ON_HOLD, REJECTED | DISPOSED | method and reason |

- Sample codes are `SMP-YYYY-NNNN`. One record can hold a quantity; register separate records if
  pieces need separate tracking. Return and disposal apply to the whole record.
- The first accepted sample moves the request to SAMPLE_RECEIVED, which blocks cancellation.
  If every sample is rejected or deleted, the request goes back to SUBMITTED_TO_LAB.
- The registered quantity may differ from the requested quantity; both are shown.
- A retest is a new sample record linked to the original (same product) with a reason.
  Starting retest test jobs belongs to Phases 5 and 8.
- Returned and disposed samples are frozen. Documents (for example a signed challan) can still be added.
- Deleting (soft) is only for wrong registrations: Received, On hold or Rejected, with no retests.

## Permissions (defaults)
`samples.view`: all seven roles, limited to samples of requests the user can see.
`samples.manage`: Super Admin, Lab Manager, Lab Engineer. `samples.delete`: Super Admin, Lab Manager.

## API (base `/api/v1`)
| Method | Path |
|---|---|
| GET, POST | /samples |
| GET | /samples/receivable-requests, /samples/by-code/:code, /samples/:id, /samples/:id/qr |
| PUT, DELETE | /samples/:id |
| POST | /samples/:id/actions, /samples/:id/attachments |
| GET, DELETE | /samples/:id/attachments/:attachmentId |

## Frontend
Samples list (code lookup, search, filters, sorting, paging, CSV), registration, detail
(actions, photos and documents, tracking, QR label printing) and a samples section on the request page.
A scanned link now survives the sign-in screen (except when a password change is forced).

## Validation
Quantity 1 to 100000; receipt time not in the future (India time on screen); delivered-by required;
condition notes required unless Good; retest needs a valid code and a reason; files follow the
Phase 2 rules, with 20 per sample.

## QR code
QR code only; a 1D barcode and scanner hardware integration are not included. The code contains
`APP_URL/samples/code/<sample code>`, so APP_URL must be an address the scanning device can reach.
`localhost` works only on the server PC. For a trial from a phone on the same trusted network:
set `APP_URL=http://<PC-IP>:5173` in `backend\.env`, restart the backend, start the frontend with
`npm run dev -- --host`, and allow the port in Windows Firewall for private networks only.
This is unencrypted HTTP, so use it only for a trial. Use HTTPS in production, and set the final
APP_URL before printing permanent labels. The label prints about 60 mm wide; check it on your printer.

## Seed data
Three new permissions and their role grants. No sample data.

## Acceptance tests
| # | Step | Expected |
|---|---|---|
| 1 | Lab Engineer opens an approved request and registers a sample | SMP code; request shows Sample received |
| 2 | Requester opens that request | Sees the sample, no action buttons; cannot cancel |
| 3 | Register Damaged without notes | Refused |
| 4 | Store, move, hold, release | Each appears in tracking with user and time |
| 5 | Return without a receiver | Refused; with a receiver the record is frozen |
| 6 | Reject the only sample of a request | Request returns to Submitted to lab |
| 7 | Register a retest with the original code and a reason | Both samples link to each other |
| 8 | Retest using a sample of another product | Refused |
| 9 | Upload a photo and a PDF, then download them | Marked Photo and Document; files intact |
| 10 | Print the label | Only the label prints |
| 11 | Open the QR link while signed out, then sign in | Sample page opens |
| 12 | Requester from another department enters the code | Sample not found |
