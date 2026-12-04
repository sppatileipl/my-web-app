# Report print formats: Internal and NABL (version 1.6.0)

Version 1.6.0 replaces the earlier layouts with the company's latest **Internal** and **NABL** report formats (F-7.8.02): header, footer, logos and page layout.

A digital report has a **Report print format**:

| Format | Header (every page) | Footer (every page) |
|---|---|---|
| **Report Print Format (Internal)** (default) | ELCOM logo, "Testing Laboratory ELCOM International ...", address, "Test Report", report no. and date of issue; "ULR no.-" only if a ULR number was entered | Disclaimer (bold), Format no., Amend No./ Date, Page x of y |
| **Report Print Format (NABL)** | The same, plus the NABL logo (it carries the certificate number) and the ULR number | Disclaimer (plain), the NABL note from Settings if any, Format no., NABL Amend No./ Date, Page x of y |

Body, both formats: "Label :- value" details, summary table (Sr. No., Test Name, Test Result, Limit), one **ANNEXURE n** page per test ("1) Test", "2) Observation Table", "Result"), Note (decision rule), Tested by / Reviewed by / Authorized by, "***End of Report***". A grey brand word (the first word of the company name, for example ELCOM) is printed behind every page, and "NOT APPROVED" stays on drafts.

Logos are the files `backend/assets/report-logo.png` (ELCOM) and `backend/assets/report-nabl-logo.png` (NABL). Replace either file with a sharper image of the same picture if you have one.

## Rules
* NABL needs the **ULR number** on the report. A NABL report cannot be submitted for review without it.
* **Settings > Report texts**: company name, lab name and address print in the header. Format no. prints in both footers. "Amendment number and date" is used by the Internal format, and "Amendment number and date for NABL reports" by the NABL format (blank = the general one). Suggested values from the new formats: Internal `03 / 17-07-2026`, NABL `04/ 22-08-2026`.
* The NABL certificate number setting is no longer printed or required: the NABL logo already shows it.
* Changing the format makes the latest PDF "outdated": generate a new revision. Existing issued PDFs are not changed.
* The signature stamp and handwritten signatures in the sample files are not printed. Reviewer and approver names are printed from the system.
* NABL controls how its symbol may be used. Have your Quality Manager check the layout against your accreditation conditions.

## Changes
* Database: migration `20261205100000_report_print_format` adds `reports.print_format` (INTERNAL or NABL).
* Backend: `reports.policy.ts`, `reports.validation.ts`, `reports.service.ts`, `reports.dto.ts`, `digital/report-html.ts`, `digital/report-data.ts`, `digital/report-types.ts`, `digital/report-pdf.ts`, `digital/digital.service.ts`, `settings/settings.policy.ts`, `settings/settings.service.ts`, `prisma/schema.prisma`, tests.
* Frontend: `components/ReportForm.tsx`, `pages/ReportDetailPage.tsx`, `pages/SettingsPage.tsx`, `lib/reports.ts`, `i18n/translations.ts`.
* API: create and update report accept `printFormat` (`INTERNAL` or `NABL`); the report detail returns it. Settings: `report.nablCertificate`, `report.nablNote`, and (1.6.0) `report.nablAmendment`.

## Version 1.6.0 changes
* `digital/report-html.ts`, `digital/report-pdf.ts`, `digital/digital.service.ts`, `settings/settings.policy.ts`, `settings/settings.service.ts`, assets `report-logo.png` and `report-nabl-logo.png`, frontend `SettingsPage.tsx`, `translations.ts`, tests. No database migration.

## Update steps (1.6.0: no database change)
Stop backend and frontend, extract the ZIP over the project, then:

    cd "C:\Software_project\TestLab Management System\backend"
    npm test
    npm run dev

    cd "C:\Software_project\TestLab Management System\frontend"
    npm run dev

## Testing steps
1. Settings: check company name, lab name, address, Format no., and both amendment texts.
2. New report > Digital > Report Print Format (NABL), enter the ULR number, link a submitted job, save.
3. Open the report > Preview. The header shows the ELCOM logo, the NABL logo and the ULR number; the footer shows the NABL amendment text.
4. Change the format to Internal: the report asks for a new revision; the header has no NABL logo and the footer uses the Internal amendment text.
