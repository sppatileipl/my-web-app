/** The menu and the rules for what each user sees. */
import type { Key } from '../i18n/translations';
import type { IconName } from './Icon';

export const REQUEST_VIEW = ['requests.view_own', 'requests.view_department', 'requests.view_all'];

export interface NavItem { to: string; label: Key; anyOf?: string[] }
export interface NavGroup { id: string; label: Key; icon: IconName; items: NavItem[] }
export type NavEntry = (NavItem & { icon: IconName }) | NavGroup;

export const MENU: NavEntry[] = [
  { to: '/', label: 'dashboard', icon: 'dashboard' },
  { to: '/my-work', label: 'myWork', icon: 'tasks' },
  { id: 'testing', label: 'grpTesting', icon: 'testing', items: [
    { to: '/requests', label: 'testRequests', anyOf: REQUEST_VIEW },
    { to: '/samples', label: 'samples', anyOf: ['samples.view'] },
    { to: '/test-jobs', label: 'testJobs', anyOf: ['jobs.view'] },
    { to: '/schedule', label: 'schedule', anyOf: ['jobs.view'] },
  ] },
  { id: 'reports', label: 'grpReports', icon: 'reports', items: [
    { to: '/reports', label: 'testReports', anyOf: ['reports.view'] },
    { to: '/issued-reports', label: 'issuedReports', anyOf: ['reports.view_issued'] },
    { to: '/analytics', label: 'analytics', anyOf: ['analytics.view'] },
  ] },
  { id: 'equipment', label: 'grpEquipment', icon: 'equipment', items: [
    { to: '/equipment', label: 'equipment', anyOf: ['equipment.view'] },
    { to: '/calibration', label: 'calibration', anyOf: ['equipment.view'] },
    { to: '/maintenance', label: 'maintenance', anyOf: ['equipment.view'] },
  ] },
  { id: 'master', label: 'grpMaster', icon: 'master', items: [
    { to: '/test-master', label: 'testMaster', anyOf: ['testmaster.view'] },
    { to: '/masters', label: 'masters', anyOf: ['masters.view'] },
    { to: '/departments', label: 'departments', anyOf: ['departments.view'] },
  ] },
  { id: 'admin', label: 'grpAdmin', icon: 'admin', items: [
    { to: '/users', label: 'users', anyOf: ['users.view'] },
    { to: '/roles', label: 'roles', anyOf: ['roles.view'] },
    { to: '/audit', label: 'auditTrail', anyOf: ['audit.view'] },
  ] },
  { to: '/settings', label: 'settings', icon: 'settings' },
];

export const isGroup = (e: NavEntry): e is NavGroup => 'items' in e;

/**
 * Only permitted items stay. A group with nothing permitted disappears, and a group with a single
 * item becomes a direct link, so that nobody has to open a group to find one thing.
 */
export function visibleMenu(can: (permission: string) => boolean): NavEntry[] {
  const allowed = (item: NavItem) => !item.anyOf || item.anyOf.some(can);
  return MENU.flatMap((entry): NavEntry[] => {
    if (!isGroup(entry)) return allowed(entry) ? [entry] : [];
    const items = entry.items.filter(allowed);
    if (!items.length) return [];
    return items.length === 1 ? [{ ...items[0], icon: entry.icon }] : [{ ...entry, items }];
  });
}

export const isUnder = (path: string, to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));

/** The menu entry of the page that is open, and its group if it has one. */
export function locate(entries: NavEntry[], path: string): { group: NavGroup | null; item: NavItem | null } {
  for (const entry of entries) {
    if (isGroup(entry)) {
      const item = entry.items.find((i) => isUnder(path, i.to));
      if (item) return { group: entry, item };
    } else if (isUnder(path, entry.to)) return { group: null, item: entry };
  }
  return { group: null, item: null };
}
