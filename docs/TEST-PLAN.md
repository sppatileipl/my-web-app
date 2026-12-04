# Test Plan (Test master)

"Test template" is now called **Test Plan** on screen. API paths and table names are unchanged.

## What changed
* Entry form in the layout of the lab's Excel test plan: Title, Reference Standard, Date, Revision,
  Sr. No., Test Requirement, Specification (two columns), No of samples, Prepared by and Approved by.
* Test Requirement rows can be added (at the end or below a row), removed and reordered.
* **Result settings** of a row keep the kind, unit, limits and formula used by test jobs. A new row is "Pass or fail".
* The detail page shows the plan and has **Print / Save PDF** (A4 landscape).
* "Prepared by" is the user who created the plan. "Approved by" is the user who activated it; a draft shows none.
* A whole number in "No of samples" prepares sample rows 1..n (see Other settings).

## Import from Excel
On **New Test Plan** or **Edit**, choose an `.xlsx` file (up to 1 MB) in the lab's format.
* Read: Title, Reference Standard, Date (day.month.year), Test Requirement, both Specification columns,
  No of samples, and the designations under Prepared by / Approved by.
* A line without a Test Requirement is added to the test above it.
* Not read: names, revision, logo, Code. Cell formatting is not kept.
* The file only fills the form. Nothing is saved until **Save draft**. The file itself is not uploaded.
* Imported rows are "Pass or fail"; set limits under Result settings if needed.

## Test Plan replaces Test Method
* The **Test methods** tab and `/test-methods` API are removed.
* A Test Plan now holds **Test type** (required) and **Reference Standard** itself; digital reports show the plan code and name.
* Migration `20261207100000_plan_replaces_method` copies each plan's type and standard from its old method.
  The old table is kept, unused.
* Older documents in this folder that mention "test method" describe the earlier behaviour.

## Test type removed
* A Test Plan needs no test type. The **Test types** tab and `/test-types` API are removed.
* Migration `20261208100000_plan_without_test_type` makes the old column optional. Plans that already have a type
  keep it and their reports still show **Discipline**; reports of new plans have no Discipline line.
* This replaces the Test type statements in the section above.

## Database
Migration `20261206100000_test_plan_format` adds optional columns only.

## API
`GET /test-templates/branding` (testmaster.view). Create and update accept the optional fields
`referenceStandard, planDate, noOfSamples, preparedDesignation, approvedDesignation` and `condition` per parameter.

## Validation
Title and Test Requirement 1-200 characters; Specification columns up to 2000; at most 60 rows; Date must be a real date.

## Logo
The printed plan uses `backend/assets/report-logo.png`, the same file as the digital reports.

## Testing steps
1. Master data > Test master > **Test Plan** > New Test Plan.
2. Add three rows, insert one between them, remove one, then Save draft.
3. Open it again with Edit: all values and the row order are kept.
4. Activate it, then Print / Save PDF.
5. Create a test job with this plan: each Test Requirement appears in result entry.
6. An older template still opens, with its limits under Result settings.

## Reading on "Pass or fail" rows

A "Pass or fail" row has an optional reading box above the Pass / Fail / N/A list, in test job result entry. The person still chooses the verdict; the reading is not judged against limits. The reading is saved with the job result and printed in the digital report. No database migration or seed change is needed, and it applies to existing plans and jobs.

Test: in a test job, type a reading, choose Pass, save the draft, reload the page and check that the reading is still there, then check the report preview.

## "Try the test plan" removed

The trial section on the Test Plan page is removed. Delete `frontend/src/components/TemplateTryOut.tsx` after extracting the update. No database change. Test: open a Draft and an Active plan; neither shows the section, and Edit, Activate, New revision and Print still work.
