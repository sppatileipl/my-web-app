# Workflow change: no Department Head approval, no QA review

Request -> Lab -> Sample -> Test job -> Engineer prepares and submits the report -> Lab Manager reviews and approves -> Issue

## What changed
* Departments: "Department Head approval" is switched off for all departments and is off for new ones. It can be switched on again per department.
* Reports: the separate QA review step, the `POST /reports/{id}/review` endpoint and the `reports.review` permission are removed. `reports.approve` reviews and approves, or returns for correction. A person who helped prepare a report still cannot approve it.
* The approver is recorded and printed as both "Reviewed by" and "Authorized by". Reports reviewed before this change keep their first reviewer.
* QA Engineer role: not seeded or assignable any more. It is deleted if no account ever used it. Otherwise existing accounts keep read access and are hidden from the role list: give them another role or deactivate them under Users.
* The "QA" department (Quality Assurance) is not changed.

## Database
Migration `20261209100000_lab_manager_review`. Back up the database first.

    cd backend
    npm run db:migrate
    npm run db:generate
    npm run db:seed
    npm test

With Docker: `docker compose up -d --build`, then check that the migration ran.

## Requests already waiting
Requests in "Pending approval" are not moved. The Department Head can still approve them, or the requester can cancel and raise them again.

## Testing steps
1. Submit a new request. It must go straight to "Submitted to lab".
2. As Lab Engineer, create a report, preview it and submit it.
3. As Lab Manager, check the "Reports waiting for approval" list, then Approve and issue. Check the PDF signature block.
4. Return another report for correction and submit it again.
5. As Lab Engineer, confirm there is no Approve button.
6. Under Users, confirm QA Engineer is not offered as a role.

## Pending samples tab

Samples has two tabs. "Pending samples" lists requests in "Submitted to lab" that have no sample yet, earliest required date first, with a "Register sample" button for users with `samples.manage`. A request leaves the tab when its first sample is registered; further quantity is still registered through "Register sample". No database or backend change.

Test: submit a request, check it is in the tab, register its sample from the button, and check it moves to "Registered samples".
