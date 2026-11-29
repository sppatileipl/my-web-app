/** Single source of truth for all permissions and default role grants. */
export const PERMISSIONS = [
  { code: 'users.view', module: 'Users', description: 'View users in own department' },
  { code: 'users.view_all', module: 'Users', description: 'View users in every department' },
  { code: 'users.manage', module: 'Users', description: 'Create, edit, activate, deactivate and delete users' },
  { code: 'roles.view', module: 'Roles', description: 'View roles and permissions' },
  { code: 'roles.manage', module: 'Roles', description: 'Change role permissions' },
  { code: 'departments.view', module: 'Departments', description: 'View departments' },
  { code: 'departments.manage', module: 'Departments', description: 'Create, edit and delete departments' },
  { code: 'audit.view', module: 'Audit', description: 'View the audit trail' },
  { code: 'requests.view_own', module: 'Test Requests', description: 'View own test requests' },
  { code: 'requests.view_department', module: 'Test Requests', description: 'View all requests of own department' },
  { code: 'requests.view_all', module: 'Test Requests', description: 'View submitted requests of every department' },
  { code: 'requests.create', module: 'Test Requests', description: 'Create and submit test requests' },
  { code: 'requests.create_any_department', module: 'Test Requests', description: 'Create requests for any department' },
  { code: 'requests.approve', module: 'Test Requests', description: 'Approve, reject or send back requests of own department' },
  { code: 'requests.comment', module: 'Test Requests', description: 'Comment on test requests' },
  { code: 'masters.view', module: 'Customers and Products', description: 'View customers and products' },
  { code: 'masters.manage', module: 'Customers and Products', description: 'Create, edit and delete customers and products' },
  { code: 'samples.view', module: 'Samples', description: 'View samples of requests that are visible to the user' },
  { code: 'samples.manage', module: 'Samples', description: 'Register samples and record their movement, return and disposal' },
  { code: 'samples.delete', module: 'Samples', description: 'Delete a wrongly registered sample' },
  { code: 'equipment.view', module: 'Equipment', description: 'View equipment, calibration and maintenance records' },
  { code: 'equipment.manage', module: 'Equipment', description: 'Create, edit, retire and delete equipment; void calibration records' },
  { code: 'equipment.calibrate', module: 'Equipment', description: 'Record calibrations and upload certificates' },
  { code: 'equipment.maintain', module: 'Equipment', description: 'Schedule and record maintenance' },
  { code: 'equipment.import', module: 'Equipment', description: 'Import equipment and calibration from a CSV file' },
  { code: 'testmaster.view', module: 'Test Master', description: 'View test types, standards, methods and templates' },
  { code: 'testmaster.manage', module: 'Test Master', description: 'Change the test master and activate or retire templates' },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]['code'];

export const SUPER_ADMIN = 'SUPER_ADMIN';

export const ROLES: { code: string; name: string; description: string; permissions: PermissionCode[] }[] = [
  { code: SUPER_ADMIN, name: 'Super Admin', description: 'Full system access', permissions: PERMISSIONS.map((p) => p.code) },
  { code: 'LAB_MANAGER', name: 'Lab Manager', description: 'Manages the TestLab and approves reports',
    permissions: ['users.view', 'users.view_all', 'departments.view', 'audit.view',
      'requests.view_all', 'requests.comment', 'masters.view', 'masters.manage',
      'samples.view', 'samples.manage', 'samples.delete',
      'equipment.view', 'equipment.manage', 'equipment.calibrate', 'equipment.maintain',
      'testmaster.view', 'testmaster.manage'] },
  { code: 'LAB_ENGINEER', name: 'Lab Engineer / Test Operator', description: 'Performs tests', permissions: ['departments.view', 'requests.view_all', 'requests.comment', 'masters.view', 'samples.view', 'samples.manage',
    'equipment.view', 'equipment.calibrate', 'equipment.maintain', 'testmaster.view'] },
  { code: 'QA_ENGINEER', name: 'QA Engineer', description: 'Reviews test results',
    permissions: ['departments.view', 'requests.view_all', 'requests.comment', 'masters.view', 'samples.view', 'equipment.view', 'testmaster.view'] },
  { code: 'DEPT_REQUESTER', name: 'Department Requester', description: 'Raises test requests',
    permissions: ['departments.view', 'requests.view_own', 'requests.create', 'requests.comment', 'masters.view', 'samples.view'] },
  { code: 'DEPT_HEAD', name: 'Department Head', description: 'Approves department requests',
    permissions: ['users.view', 'departments.view', 'requests.view_department', 'requests.create', 'requests.approve',
      'requests.comment', 'masters.view', 'samples.view'] },
  { code: 'AUDITOR', name: 'Auditor', description: 'Read-only oversight',
    permissions: ['users.view', 'users.view_all', 'roles.view', 'departments.view', 'audit.view',
      'requests.view_all', 'masters.view', 'samples.view', 'equipment.view', 'testmaster.view'] },
];

/** Roles that must always belong to a department. */
export const DEPARTMENT_ROLES = ['DEPT_REQUESTER', 'DEPT_HEAD'];

/**
 * Which default permissions the seed should grant to a role. New roles and Super Admin
 * get all their defaults. Existing roles only get permissions introduced by this run,
 * so changes made by an administrator are kept.
 */
export function grantsToApply(
  roleCode: string, defaults: readonly string[], isNewRole: boolean, newPermissions: ReadonlySet<string>,
): string[] {
  if (isNewRole || roleCode === SUPER_ADMIN) return [...defaults];
  return defaults.filter((p) => newPermissions.has(p));
}
