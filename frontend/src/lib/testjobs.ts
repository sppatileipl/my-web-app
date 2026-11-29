import { Key } from '../i18n/translations';
import { Entries, Evaluation, Layout, Parameter, Verdict } from './testmaster';

export type JobStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'SUBMITTED' | 'CANCELLED';
export interface JobEquipment {
  id: number; equipmentCode: string; name: string; calibrationRequired: boolean; certificateNumber: string | null;
  calibrationDate: string | null; calibrationDueDate: string | null; calibrationState: string;
}
export interface JobRow {
  id: number; jobNumber: string; status: JobStatus; verdict: Verdict | null; sampleId: number; sampleCode: string;
  sampleDescription: string; requestNumber: string; priority: string; templateCode: string; templateRevision: number;
  testName: string; engineerId: number; engineerName: string; plannedStart: string; plannedEnd: string;
  overdue: boolean; equipment: JobEquipment[];
}
export interface JobDetail extends JobRow {
  version: number; instructions: string | null; remarks: string | null; layout: Layout; rowHeading: string;
  procedureText: string | null; acceptanceCriteria: string | null; calibrationLapsed: boolean;
  cancelReason: string | null; startedAt: string | null; submittedAt: string | null; submittedBy: string | null;
  createdBy: string; parameters: Parameter[];
  input: { common: Entries; rows: { label: string; values: Entries }[] };
  evaluation: Evaluation;
  timer: {
    running: boolean; totalSeconds: number;
    entries: { id: number; startedAt: string; stoppedAt: string | null; startedBy: string; stoppedBy: string | null }[];
  };
  logs: { id: number; loggedOn: string; counter: number | null; condition: string; remarks: string; createdBy: string }[];
  attachments: { id: number; name: string; category: string; sizeBytes: number; uploadedBy: string; createdAt: string }[];
  events: { id: number; eventType: string; details: string | null; userName: string; createdAt: string }[];
  actions: Record<'edit' | 'cancel' | 'remove' | 'reopen' | 'startTimer' | 'stopTimer' | 'enterResults' | 'submit' | 'attach', boolean>;
}

export const JOB_STATUS_LABEL: Record<JobStatus, Key> = {
  SCHEDULED: 'jobScheduled', IN_PROGRESS: 'jobInProgress', SUBMITTED: 'jobSubmitted', CANCELLED: 'jobCancelled',
};
export const JOB_STATUS_STYLE: Record<JobStatus, string> = {
  SCHEDULED: 'bg-sky-100 text-sky-800', IN_PROGRESS: 'bg-amber-100 text-amber-800',
  SUBMITTED: 'bg-emerald-100 text-emerald-800', CANCELLED: 'bg-slate-200 text-slate-700',
};
export const CONDITION_LABEL: Record<string, Key> = { OK: 'logOk', NOT_OK: 'logNotOk', INFO: 'logInfo' };
export const JOB_EVENT_LABEL: Record<string, Key> = {
  CREATED: 'jeCreated', RESCHEDULED: 'jeRescheduled', CANCELLED: 'jeCancelled', REOPENED: 'jeReopened',
  TIMER_STARTED: 'jeTimerStarted', TIMER_STOPPED: 'jeTimerStopped', SUBMITTED: 'jeSubmitted',
  FILES_ADDED: 'jeFilesAdded', FILE_REMOVED: 'jeFileRemoved',
};
export const JOB_QUERY_KEYS = ['test-jobs', 'test-job', 'job-calendar'];

export const duration = (seconds: number) =>
  `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`;
