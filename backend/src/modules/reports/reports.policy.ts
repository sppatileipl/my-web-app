/** Pure report rules: who may do what, and when a draft may go for review. */
export const REPORT_STATUSES = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ISSUED', 'REVISED', 'CANCELLED'] as const;
/** Layout of a digital report's PDF. NABL is for work done under the laboratory's accreditation. */
export const PRINT_FORMATS = ['INTERNAL', 'NABL'] as const;
export type PrintFormat = (typeof PRINT_FORMATS)[number];
export const CONCLUSIONS = ['PASS', 'FAIL', 'OBSERVATION', 'NA'] as const;
export type Conclusion = (typeof CONCLUSIONS)[number];

export const MAX_REPORT_JOBS = 20;
export const MAX_REPORT_EQUIPMENT = 20;
export const MAX_REVISION_FILES = 10;
/** PDF, Word, Excel and scanned images only. */
export const REPORT_EXTENSIONS = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg'];

export const formatReportNumber = (year: number, n: number) => `TR-${year}-${String(n).padStart(4, '0')}`;

export interface ReportFacts {
  status: string; engineerId: number; createdBy: number; currentVersion: number; everSubmitted: boolean;
  source?: string;
  /** Everyone who had a hand in the content: creator, engineers, submitter and revision authors. */
  preparerIds?: number[];
}

/** A report is changed only while it is a draft, or an issued report that is being revised. */
export const isEditable = (status: string) => status === 'DRAFT' || status === 'REVISED';

/** Why this person may not approve the report, or null. Nobody approves their own work. */
export function dutyConflict(r: ReportFacts, actorId: number): 'PREPARER' | null {
  return [r.createdBy, r.engineerId, ...(r.preparerIds ?? [])].includes(actorId) ? 'PREPARER' : null;
}

export function reportActions(r: ReportFacts, actor: { id: number; permissions: string[] }) {
  const manageAll = actor.permissions.includes('reports.manage_all');
  const own = r.engineerId === actor.id || r.createdBy === actor.id;
  const prepare = actor.permissions.includes('reports.prepare') && (manageAll || own);
  const draft = isEditable(r.status);
  const has = (code: string) => actor.permissions.includes(code);
  const underReview = r.status === 'UNDER_REVIEW';
  const independent = dutyConflict(r, actor.id) === null;
  return {
    edit: prepare && draft,
    // A manual report takes uploaded files. A digital report takes only PDFs made by the application.
    upload: prepare && draft && r.source !== 'DIGITAL',
    generate: prepare && draft && r.source === 'DIGITAL',
    submit: prepare && draft && r.currentVersion > 0,
    // The approver (Lab Manager) reviews and approves in one step.
    approve: has('reports.approve') && underReview && independent,
    issue: has('reports.issue') && r.status === 'APPROVED',
    revise: manageAll && r.status === 'ISSUED',
    returnToDraft: has('reports.approve') && (underReview || r.status === 'APPROVED'),
    // Cancelling an issued report withdraws it.
    cancel: manageAll && r.status !== 'CANCELLED',
    // A report that was once sent for review is a record: it can only be cancelled.
    remove: manageAll && r.status === 'DRAFT' && !r.everSubmitted,
  };
}

export interface LinkedJob { jobNumber: string; status: string; verdict: string | null }
export interface DraftFacts {
  currentVersion: number; conclusion: string | null; remarks: string | null; jobs: LinkedJob[];
  source?: string;
  printFormat?: string;
  ulrNumber?: string | null;
  /** Digital reports only: the data differs from what the latest PDF was made from. */
  pdfOutdated?: boolean;
  /** Under revision: the revision number that was issued last. */
  issuedVersionNo?: number | null;
}

export function submitBlockers(r: DraftFacts): string[] {
  const out: string[] = [];
  const digital = r.source === 'DIGITAL';
  if (r.currentVersion < 1) out.push(digital ? 'Generate the PDF first' : 'Upload the report file first');
  else if (digital && r.pdfOutdated) out.push('The report data changed after the latest PDF. Generate a new revision');
  if (r.issuedVersionNo && r.currentVersion <= r.issuedVersionNo) {
    out.push(digital ? 'Generate a new revision before submitting' : 'Upload a new revision before submitting');
  }
  if (digital && !r.jobs.length) out.push('Link at least one test job');
  if (!r.conclusion) out.push('Choose the conclusion of the report');
  if (digital && r.printFormat === 'NABL' && !r.ulrNumber?.trim()) out.push('Enter the ULR number: the NABL print format needs it');
  const unfinished = r.jobs.filter((j) => j.status !== 'SUBMITTED').map((j) => j.jobNumber);
  if (unfinished.length) out.push(`Results are not submitted for: ${unfinished.join(', ')}`);
  const failed = r.jobs.filter((j) => j.verdict === 'FAIL').map((j) => j.jobNumber);
  if (failed.length && (r.conclusion === 'PASS' || r.conclusion === 'NA')) {
    out.push(`The conclusion cannot be Pass or Not applicable because these tests failed: ${failed.join(', ')}`);
  }
  const observed = r.jobs.filter((j) => j.verdict === 'OBSERVATION').map((j) => j.jobNumber);
  const needsReason = r.conclusion === 'FAIL' || r.conclusion === 'OBSERVATION' || observed.length > 0;
  if (needsReason && !r.remarks?.trim()) out.push('Add remarks that explain the failure or observation');
  return out;
}
