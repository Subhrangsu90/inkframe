/** What a person may be on a document (product plan, section 4.7). */
type Role = 'viewer' | 'commenter' | 'editor' | 'owner';

/**
 * `read` covers export and print, `edit` covers renaming and restoring versions,
 * and `manage` covers link access, transfer, trash and restore.
 */
type Action = 'read' | 'comment' | 'edit' | 'invite' | 'manage';

const allowed: Record<Role, readonly Action[]> = {
  viewer: ['read'],
  commenter: ['read', 'comment'],
  editor: ['read', 'comment', 'edit', 'invite'],
  owner: ['read', 'comment', 'edit', 'invite', 'manage'],
};

const roleCan = (role: Role, action: Action): boolean => allowed[role].includes(action);

/** Members with other roles arrive with sharing (Phase 3). Until then only the owner has one. */
const roleOf = (user: { id: string }, document: { ownerId: string }): Role | null =>
  document.ownerId === user.id ? 'owner' : null;

/**
 * The one place that decides who may do what, for REST and collaboration.
 * Row-level security checks it again in the database.
 */
const can = (user: { id: string }, action: Action, document: { ownerId: string }): boolean => {
  const role = roleOf(user, document);
  return role !== null && roleCan(role, action);
};

export { can, roleCan };
export type { Action, Role };
