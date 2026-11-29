import { Key } from '../i18n/translations';

export const SAMPLE_STATUS_LABEL: Record<string, Key> = {
  RECEIVED: 'sampleReceivedStatus', IN_STORAGE: 'sampleInStorage', ON_HOLD: 'sampleOnHold',
  REJECTED: 'sampleRejected', RETURNED: 'sampleReturned', DISPOSED: 'sampleDisposed',
};
export const SAMPLE_STATUS_STYLE: Record<string, string> = {
  RECEIVED: 'bg-sky-100 text-sky-800', IN_STORAGE: 'bg-emerald-100 text-emerald-800', ON_HOLD: 'bg-amber-100 text-amber-900',
  REJECTED: 'bg-red-100 text-red-800', RETURNED: 'bg-slate-200 text-slate-700', DISPOSED: 'bg-slate-100 text-slate-500',
};
export const CONDITION_LABEL: Record<string, Key> = {
  GOOD: 'conditionGood', DAMAGED: 'conditionDamaged', INCOMPLETE: 'conditionIncomplete', OTHER: 'conditionOther',
};
export const EVENT_LABEL: Record<string, Key> = {
  REGISTERED: 'eventRegistered', UPDATED: 'eventUpdated', STORED: 'eventStored', MOVED: 'eventMoved', HELD: 'eventHeld',
  RELEASED: 'eventReleased', REJECTED: 'sampleRejected', RETURNED: 'sampleReturned', DISPOSED: 'sampleDisposed',
  DELETED: 'eventDeleted',
};

export type SampleAction = 'store' | 'move' | 'hold' | 'release' | 'reject' | 'return' | 'dispose';
export const SAMPLE_ACTION_LABEL: Record<SampleAction, Key> = {
  store: 'actionStore', move: 'actionMove', hold: 'actionHold', release: 'actionRelease',
  reject: 'actionRejectSample', return: 'actionReturn', dispose: 'actionDispose',
};

export interface Sample {
  id: number; sampleCode: string;
  request: {
    id: number; requestNumber: string; projectName: string; status: string; department: string;
    product: string; requestedQuantity: number;
  };
  description: string; quantity: number; unit: string; batchNumber: string | null; serialNumbers: string | null;
  condition: string; conditionNotes: string | null; receivedAt: string; receivedFrom: string; receivedBy: string;
  storageLocation: string | null; status: string; retestOf: { id: number; sampleCode: string } | null;
  retestReason: string | null; version: number;
}
export interface SampleDetail extends Sample {
  retests: { id: number; sampleCode: string }[];
  attachments: { id: number; name: string; category: string; sizeBytes: number; uploadedBy: string; createdAt: string }[];
  events: {
    id: number; eventType: string; toStatus: string; location: string | null; handedTo: string | null;
    method: string | null; referenceNo: string | null; remarks: string | null; userName: string; createdAt: string;
  }[];
  allowed: { actions: SampleAction[]; edit: boolean; attach: boolean; removeAttachment: boolean; delete: boolean };
}

/** Value for a datetime-local input, always shown in India time. */
export const toIndiaInput = (iso?: string) =>
  new Date((iso ? new Date(iso).getTime() : Date.now()) + 330 * 60_000).toISOString().slice(0, 16);
export const fromIndiaInput = (value: string) => `${value}:00+05:30`;
