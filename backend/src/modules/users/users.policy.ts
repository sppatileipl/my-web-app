/** Pure access rules, kept free of database code so they are easy to test. */
export interface Actor { id: number; roleCode: string; departmentId: number | null; permissions: string[] }

/** undefined = all departments; a number = that department only (-1 matches nothing). */
export function departmentScope(actor: Actor): number | undefined {
  if (actor.permissions.includes('users.view_all')) return undefined;
  return actor.departmentId ?? -1;
}

/** Applies to reading and managing: without users.view_all, only the actor's own department. */
export function inScope(actor: Actor, departmentId: number | null): boolean {
  const scope = departmentScope(actor);
  return scope === undefined || scope === departmentId;
}

/**
 * A non-Super-Admin may only manage or assign roles whose permissions are a subset
 * of their own, and may never touch the Super Admin role.
 */
export function canManageRole(actor: Actor, roleCode: string, rolePermissions: string[]): boolean {
  if (actor.roleCode === 'SUPER_ADMIN') return true;
  if (roleCode === 'SUPER_ADMIN') return false;
  return rolePermissions.every((p) => actor.permissions.includes(p));
}
