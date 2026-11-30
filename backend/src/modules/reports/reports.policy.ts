/** Pure report rules: who may do what, and when a draft may go for review. */
export const REPORT_STATUSES = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ISSUED', 'REVISED', 'CANCELLED'] as const;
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
}

export function reportActions(r: ReportFacts, actor: { id: number; permissions: string[] }) {
  const manageAll = actor.permissions.includes('reports.manage_all');
  const own = r.engineerId === actor.id || r.createdBy === actor.id;
  const prepare = actor.permissions.includes('reports.prepare') && (manageAll || own);
  const draft = r.status === 'DRAFT';
  return {
    edit: prepare && draft,
    // A manual report takes uploaded files. A digital report takes only PDFs made by the application.
    upload: prepare && draft && r.source !== 'DIGITAL',
    generate: prepare && draft && r.source === 'DIGITAL',
    submit: prepare && draft && r.currentVersion > 0,
    returnToDraft: actor.permissions.includes('reports.review') && r.status === 'UNDER_REVIEW',
    cancel: manageAll && (draft || r.status === 'UNDER_REVIEW'),
    // A report that was once sent for review is a record: it can only be cancelled.
    remove: manageAll && draft && !r.everSubmitted,
  };
}

export interface LinkedJob { jobNumber: string; status: string; verdict: string | null }
export interface DraftFacts {
  currentVersion: number; conclusion: string | null; remarks: string | null; jobs: LinkedJob[];
  source?: string;
  /** Digital reports only: the data differs from what the latest PDF was made from. */
  pdfOutdated?: boolean;
}

export function submitBlockers(r: DraftFacts): string[] {
  const out: string[] = [];
  const digital = r.source === 'DIGITAL';
  if (r.currentVersion < 1) out.push(digital ? 'Generate the PDF first' : 'Upload the report file first');
  else if (digital && r.pdfOutdated) out.push('The report data changed after the latest PDF. Generate a new revision');
  if (digital && !r.jobs.length) out.push('Link at least one test job');
  if (!r.conclusion) out.push('Choose the conclusion of the report');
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
