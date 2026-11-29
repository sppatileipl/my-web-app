/** Pure sample lifecycle rules. */
export const SAMPLE_STATUSES = ['RECEIVED', 'IN_STORAGE', 'ON_HOLD', 'REJECTED', 'RETURNED', 'DISPOSED'] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];
export const SAMPLE_ACTIONS = ['store', 'move', 'hold', 'release', 'reject', 'return', 'dispose'] as const;
export type SampleAction = (typeof SAMPLE_ACTIONS)[number];
export const CONDITIONS = ['GOOD', 'DAMAGED', 'INCOMPLETE', 'OTHER'] as const;

const FROM: Record<SampleAction, SampleStatus[]> = {
  store: ['RECEIVED'],
  move: ['IN_STORAGE'],
  hold: ['RECEIVED', 'IN_STORAGE'],
  release: ['ON_HOLD'],
  reject: ['RECEIVED', 'ON_HOLD'],
  return: ['RECEIVED', 'IN_STORAGE', 'ON_HOLD', 'REJECTED'],
  dispose: ['RECEIVED', 'IN_STORAGE', 'ON_HOLD', 'REJECTED'],
};

export const sampleActions = (status: string): SampleAction[] =>
  SAMPLE_ACTIONS.filter((a) => (FROM[a] as string[]).includes(status));

/** A released sample goes back to storage if it already has a location. */
export function nextSampleStatus(action: SampleAction, hasLocation: boolean): SampleStatus {
  switch (action) {
    case 'store':
    case 'move': return 'IN_STORAGE';
    case 'hold': return 'ON_HOLD';
    case 'release': return hasLocation ? 'IN_STORAGE' : 'RECEIVED';
    case 'reject': return 'REJECTED';
    case 'return': return 'RETURNED';
    case 'dispose': return 'DISPOSED';
  }
}

export const EVENT_TYPE: Record<SampleAction, string> = {
  store: 'STORED', move: 'MOVED', hold: 'HELD', release: 'RELEASED', reject: 'REJECTED', return: 'RETURNED', dispose: 'DISPOSED',
};

/** Returned and disposed samples are closed: their details are frozen. */
export const isClosed = (status: string) => status === 'RETURNED' || status === 'DISPOSED';
export const canDeleteSample = (status: string) => ['RECEIVED', 'ON_HOLD', 'REJECTED'].includes(status);

export const RECEIVABLE_REQUEST_STATUSES = ['SUBMITTED_TO_LAB', 'SAMPLE_RECEIVED'];

/** Statuses showing the lab accepted a sample; a returned or disposed sample was still received. */
export const COUNTS_AS_RECEIVED: SampleStatus[] = ['RECEIVED', 'IN_STORAGE', 'ON_HOLD'];

export const formatSampleCode = (year: number, n: number) => `SMP-${year}-${String(n).padStart(4, '0')}`;
export const SAMPLE_CODE = /^SMP-\d{4}-\d{4,9}$/;
