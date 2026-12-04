/** Pure rules for what a department sees of an issued report. */
export type IssuedState = 'CURRENT' | 'UNDER_REVISION' | 'WITHDRAWN';

/** Any state other than Issued or Cancelled means that a later revision is being prepared. */
export const issuedState = (status: string): IssuedState =>
  (status === 'CANCELLED' ? 'WITHDRAWN' : status === 'ISSUED' ? 'CURRENT' : 'UNDER_REVISION');
