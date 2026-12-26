import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { appRole, currentUserId } from '../../common/config/rls';
import { user } from '../auth/auth.tables';

const isOwner = sql`owner_id = ${currentUserId}`;

/**
 * One row for each folder. What it is in, and the documents in it, have the same owner:
 * the foreign keys name the owner too. That the folders form a tree is checked by the
 * service, which holds a lock for the person.
 */
const folders = pgTable(
  'folders',
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** The folder it is in. */
    parentId: uuid(),
    name: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    unique('folders_id_owner_unique').on(table.id, table.ownerId),
    foreignKey({
      name: 'folders_parent_owner_fk',
      columns: [table.parentId, table.ownerId],
      foreignColumns: [table.id, table.ownerId],
    }).onDelete('cascade'),
    index('folders_owner_idx').on(table.ownerId),
    index('folders_parent_idx').on(table.parentId),
    check('folders_not_in_itself', sql`parent_id <> id`),
    pgPolicy('folders_own', { for: 'all', to: appRole, using: isOwner, withCheck: isOwner }),
  ],
);

export { folders };
