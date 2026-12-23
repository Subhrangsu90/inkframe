import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { appRole, currentUserId } from '../../common/config/rls';
import { user } from '../auth/auth.tables';

const isOwner = sql`owner_id = ${currentUserId}`;

/**
 * One row for each document. The text itself is stored apart from it (product
 * plan, section 4.6). Privileges are granted in the migration: `inkframe_app`
 * can't delete rows or change an owner, and `inkframe_system` has no access
 * until the first job needs it.
 */
const documents = pgTable(
  'documents',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** No cascade: a user can't be deleted while their documents still exist. */
    ownerId: text()
      .notNull()
      .references(() => user.id),
    title: text().notNull().default(''),
    /** Clients with an older schema than this are refused (section 4.3). */
    schemaVersion: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Set while the document is in the trash. */
    deletedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    index('documents_owner_updated_idx').on(table.ownerId, table.updatedAt.desc()),
    check('documents_schema_version_check', sql`schema_version >= 1`),
    pgPolicy('documents_select_own', { for: 'select', to: appRole, using: isOwner }),
    pgPolicy('documents_insert_own', { for: 'insert', to: appRole, withCheck: isOwner }),
    pgPolicy('documents_update_own', {
      for: 'update',
      to: appRole,
      using: isOwner,
      withCheck: isOwner,
    }),
  ],
);

export { documents };
