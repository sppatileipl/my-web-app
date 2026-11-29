/** Pure workflow and access rules, with no database or framework code. */
export const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'SENT_BACK', 'SUBMITTED_TO_LAB', 'SAMPLE_RECEIVED', 'REJECTED', 'CANCELLED'] as const;
export type Status = (typeof STATUSES)[number];
export const ACTIONS = ['submit', 'approve', 'reject', 'send_back', 'cancel'] as const;
export type Action = (typeof ACTIONS)[number];

export interface Actor { id: number; roleCode: string; departmentId: number | null; permissions: string[] }
export interface RequestFacts { status: string; requesterId: number; departmentId: number }

const has = (a: Actor, p: string) => a.permissions.includes(p);
const isSuper = (a: Actor) => a.roleCode === 'SUPER_ADMIN';

/** Which rows the actor may see. Drafts are private to their author (and Super Admin). */
export interface Visibility { everything: boolean; allSubmitted: boolean; departmentId: number | null; ownId: number | null }

export function visibility(a: Actor): Visibility {
  return {
    everything: isSuper(a),
    allSubmitted: has(a, 'requests.view_all'),
    departmentId: has(a, 'requests.view_department') ? a.departmentId : null,
    ownId: has(a, 'requests.view_own') || has(a, 'requests.view_department') || has(a, 'requests.create') ? a.id : null,
  };
}

export function canViewAny(a: Actor): boolean {
  return ['requests.view_own', 'requests.view_department', 'requests.view_all'].some((p) => has(a, p));
}

export function canView(a: Actor, r: RequestFacts): boolean {
  if (!canViewAny(a)) return false;
  const v = visibility(a);
  if (v.everything || v.ownId === r.requesterId) return true;
  if (r.status === 'DRAFT') return false;
  return v.allSubmitted || (v.departmentId !== null && v.departmentId === r.departmentId);
}

/** The author may act only while still allowed to raise requests for that department. */
function actsAsOwner(a: Actor, r: RequestFacts): boolean {
  return a.id === r.requesterId && has(a, 'requests.create') &&
    (a.departmentId === r.departmentId || has(a, 'requests.create_any_department'));
}

export const isEditable = (status: string) => status === 'DRAFT' || status === 'SENT_BACK';
export const canEdit = (a: Actor, r: RequestFacts) => isEditable(r.status) && actsAsOwner(a, r);
export const canDelete = (a: Actor, r: RequestFacts) => r.status === 'DRAFT' && (actsAsOwner(a, r) || isSuper(a));

/** Nobody approves their own request, including Super Admin. */
export function canDecide(a: Actor, r: RequestFacts): boolean {
  if (r.status !== 'PENDING_APPROVAL' || a.id === r.requesterId || !has(a, 'requests.approve')) return false;
  return isSuper(a) || a.departmentId === r.departmentId;
}

/** Once the lab holds a sample the request can no longer be cancelled. */
export function canCancel(a: Actor, r: RequestFacts): boolean {
  const open = ['DRAFT', 'PENDING_APPROVAL', 'SENT_BACK', 'SUBMITTED_TO_LAB'].includes(r.status);
  return open && (actsAsOwner(a, r) || isSuper(a));
}

export function allowedActions(a: Actor, r: RequestFacts): Action[] {
  const out: Action[] = [];
  if (canEdit(a, r)) out.push('submit');
  if (canDecide(a, r)) out.push('approve', 'reject', 'send_back');
  if (canCancel(a, r)) out.push('cancel');
  return out;
}

export function nextStatus(action: Action, departmentNeedsApproval: boolean): Status {
  switch (action) {
    case 'submit': return departmentNeedsApproval ? 'PENDING_APPROVAL' : 'SUBMITTED_TO_LAB';
    case 'approve': return 'SUBMITTED_TO_LAB';
    case 'reject': return 'REJECTED';
    case 'send_back': return 'SENT_BACK';
    case 'cancel': return 'CANCELLED';
  }
}

export const REMARKS_REQUIRED: Action[] = ['reject', 'send_back', 'cancel'];

export const formatRequestNumber = (year: number, n: number) => `TL-${year}-${String(n).padStart(4, '0')}`;

/** Calendar date in India as YYYY-MM-DD, independent of the server time zone. */
export const todayInIndia = (now = new Date()) =>
  new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
