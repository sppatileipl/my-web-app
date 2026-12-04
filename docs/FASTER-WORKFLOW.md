# Faster workflow (version 1.7.0)

Three shortcuts. No database change, and no approval rule is relaxed.

## 1. Create report and PDF from a test job
Test job page > **Create report and PDF** (Internal or NABL). The job must be **Submitted for review**.

* One digital report draft is made from the job. The other finished tests of the same sample that are in no report yet go into the same report as further annexures.
* Filled in: title (product and test names), engineer (of the job), report date (today), conclusion (the worst verdict of the tests: FAIL, then OBSERVATION, then PASS, then NA), remarks (the remarks of failed or observed tests) and the print format you chose.
* The PDF is made at once. If it cannot be made (for example no Chrome or Edge, see docs/PHASE7.md "PDF engine"), the draft still exists and the report page shows the reason.
* It stays a draft. Edit it, then **Submit for review**. For NABL, enter the **ULR number** first.
* A job that is already in an active report is refused ("already in report ...") so that double clicks make no duplicates.
* API: `POST /reports/quick` `{jobId, printFormat?}` (needs `reports.prepare`).

## 2. Register a sample and schedule its test together
Samples > Register sample > tick **Schedule the test now** (shown to people who may create test jobs). Choose the test template, engineer, dates and equipment.

* The sample is registered first. If the job is then refused (for example an equipment calibration has lapsed), the sample stays registered and you are shown the reason on the sample page. Create the job from Test jobs.
* On success you land on the new test job page.

## 3. Approve and issue in one step
Report page > **Approve and issue** (shown to a person who may approve and issue). **Approve only** is still there.

* The independence rules are unchanged: the preparer, the tester and the reviewer cannot approve.
* If issuing fails after the approval (for example the PDF cannot be made), the report stays **Approved**, the reason is shown, and **Issue report** can be pressed again.
* API: `POST /reports/{id}/approve` `{comment, version, issueNow?}` now answers `{data: {issued, issueError}}`.

## Update steps
Stop backend and frontend, extract the ZIP over the project, then:

    cd "C:\Software_project\TestLab Management System\backend"
    npm test
    npm run dev

    cd "C:\Software_project\TestLab Management System\frontend"
    npm run dev

## Testing steps
1. Register a sample with **Schedule the test now**: you land on the new job.
2. Run the job and submit the results.
3. Job page > **Create report and PDF**: the report page opens with the draft and its PDF.
4. Submit for review, review it as a second person, then **Approve and issue** as a third person.
