import { Key } from '../i18n/translations';
import { Verdict } from './testmaster';

export type ReportStatus = 'DRAFT' | 'UNDER_REVIEW' | 'APPROVED' | 'ISSUED' | 'REVISED' | 'CANCELLED';
export interface ReportRow {
  id: number; reportNumber: string; source: string; title: string; labReference: string | null; status: ReportStatus;
  conclusion: Verdict | null; reportDate: string; currentVersion: number; sampleId: number; sampleCode: string;
  sampleDescription: string; requestId: number; requestNumber: string; engineerId: number; engineerName: string; issueCount: number;
}
export interface ReportMachine {
  id: number; equipmentCode: string; name: string; certificateNumber: string | null; calibrationDueDate: string | null;
  jobNumber?: string;
}
export interface ReportDetail extends ReportRow {
  customerDetails: string | null; productCode: string | null; productGroup: string | null;
  specification: string | null; environment: string | null; statement: string | null; includePhotos: boolean;
  printFormat: 'INTERNAL' | 'NABL';
  pdfOutdated: boolean;
  reviewedBy: string | null; reviewedAt: string | null; approvedBy: string | null; approvedAt: string | null;
  revisionReason: string | null; dutyConflict: 'PREPARER' | null;
  issues: { id: number; issueNo: number; revisionNo: number; reason: string | null; reviewedBy: string;
    approvedBy: string; issuedBy: string; issuedAt: string; fileName: string | null; sha256: string | null }[];
  version: number; ulrNumber: string | null; remarks: string | null; returnReason: string | null;
  cancelReason: string | null; createdBy: string; submittedBy: string | null; submittedAt: string | null;
  jobs: { id: number; jobNumber: string; status: string; verdict: Verdict | null; testName: string;
    templateCode: string; engineerName: string }[];
  jobEquipment: ReportMachine[]; equipment: ReportMachine[];
  revisions: { id: number; versionNo: number; changeNote: string; uploadedBy: string; createdAt: string;
    files: { id: number; name: string; sizeBytes: number; sha256: string }[] }[];
  events: { id: number; eventType: string; details: string | null; userName: string; createdAt: string }[];
  unlinkedFailedJobs: string[]; submitBlockers: string[];
  actions: Record<'edit' | 'upload' | 'generate' | 'submit' | 'review' | 'approve' | 'issue' | 'revise' | 'returnToDraft' | 'cancel' | 'remove', boolean>;
}

export const REPORT_STATUS_LABEL: Record<ReportStatus, Key> = {
  DRAFT: 'rsDraft', UNDER_REVIEW: 'rsReview', APPROVED: 'rsApproved', ISSUED: 'rsIssued', REVISED: 'rsRevised',
  CANCELLED: 'rsCancelled',
};
export const REPORT_STATUS_STYLE: Record<ReportStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-800', UNDER_REVIEW: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-sky-100 text-sky-800', ISSUED: 'bg-emerald-100 text-emerald-800',
  REVISED: 'bg-violet-100 text-violet-800', CANCELLED: 'bg-red-100 text-red-800',
};
export const REPORT_EVENT_LABEL: Record<string, Key> = {
  CREATED: 'reCreated', EDITED: 'reEdited', REVISION_ADDED: 'reRevision', SUBMITTED: 'reSubmitted',
  RETURNED: 'reReturned', CANCELLED: 'reCancelled', PDF_GENERATED: 'rePdfGenerated',
  REVIEWED: 'reReviewed', APPROVED: 'reApproved', ISSUED: 'reIssued', REVISION_STARTED: 'reRevisionStarted',
  DELETED: 'reDeleted',
};
export const reportKindLabel = (source: string): Key => (source === 'DIGITAL' ? 'kindDigital' : 'kindManual');
export const REPORT_QUERY_KEYS = ['reports', 'report', 'report-options', 'report-sample-jobs'];

export interface IssuedReport {
  id: number; reportNumber: string; requestNumber: string; sampleCode: string; title: string; conclusion: Verdict;
  issueNo: number; issuedAt: string; approvedBy: string; revisionReason: string | null;
  state: 'CURRENT' | 'UNDER_REVISION' | 'WITHDRAWN'; withdrawnReason: string | null;
  files: { id: number; name: string; sizeBytes: number }[];
}
export const ISSUED_STATE_LABEL: Record<IssuedReport['state'], Key> = {
  CURRENT: 'issuedCurrent', UNDER_REVISION: 'issuedUnderRevision', WITHDRAWN: 'issuedWithdrawn',
};
