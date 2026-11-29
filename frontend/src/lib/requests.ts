import { Key } from '../i18n/translations';

export const STATUS_LABEL: Record<string, Key> = {
  DRAFT: 'statusDraft', PENDING_APPROVAL: 'statusPending', SENT_BACK: 'statusSentBack',
  SUBMITTED_TO_LAB: 'statusSubmitted', SAMPLE_RECEIVED: 'statusSampleReceived', REJECTED: 'statusRejected', CANCELLED: 'statusCancelled',
};
export const STATUS_STYLE: Record<string, string> = {
  DRAFT: 'bg-slate-200 text-slate-700', PENDING_APPROVAL: 'bg-amber-100 text-amber-900',
  SENT_BACK: 'bg-orange-100 text-orange-900', SUBMITTED_TO_LAB: 'bg-emerald-100 text-emerald-800',
  SAMPLE_RECEIVED: 'bg-sky-100 text-sky-800',
  REJECTED: 'bg-red-100 text-red-800', CANCELLED: 'bg-slate-100 text-slate-500',
};
export const PRIORITY_LABEL: Record<string, Key> = {
  LOW: 'priorityLow', NORMAL: 'priorityNormal', HIGH: 'priorityHigh', URGENT: 'priorityUrgent',
};
export const PRIORITY_STYLE: Record<string, string> = {
  LOW: 'text-slate-500', NORMAL: 'text-slate-700', HIGH: 'text-orange-700 font-semibold', URGENT: 'text-red-700 font-semibold',
};

export interface Named { id: number; name: string }
export interface TestRequest {
  id: number; requestNumber: string; projectName: string; department: Named; requester: Named;
  customer: Named | null; product: Named & { code: string }; sampleDescription: string; sampleQuantity: number;
  testsRequired: string; priority: string; requiredDate: string; remarks: string | null; status: string;
  version: number; overdue: boolean; submittedAt: string | null; createdAt: string;
}
export type Action = 'submit' | 'approve' | 'reject' | 'send_back' | 'cancel';
export interface RequestDetail extends TestRequest {
  attachments: { id: number; name: string; sizeBytes: number; uploadedBy: string; createdAt: string }[];
  comments: { id: number; body: string; userName: string; createdAt: string }[];
  history: { id: number; fromStatus: string | null; toStatus: string; remarks: string | null; userName: string; createdAt: string }[];
  allowed: { actions: Action[]; edit: boolean; delete: boolean; comment: boolean };
}

/** YYYY-MM-DD shown as DD-MM-YYYY, with no time-zone conversion. */
export const showDate = (d: string) => d.split('-').reverse().join('-');
export const showDateTime = (d: string) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
export const showSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
export const ACCEPTED_FILES = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg';

export function filesForm(files: File[]): FormData {
  const form = new FormData();
  for (const f of files) form.append('files', f);
  return form;
}
