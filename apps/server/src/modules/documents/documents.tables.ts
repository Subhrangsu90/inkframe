import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { appRole, currentUserId, systemRole } from '../../common/config/rls';
import { user } from '../auth/auth.tables';

/** Milliseconds, like a JavaScript date, so a list cursor points at exactly one row. */
const time = () => timestamp({ withTimezone: true, precision: 3 });

const isOwner = sql`owner_id = ${currentUserId}`;

/**
 * One row for each document. The text itself is stored apart from it (product
 * plan, section 4.6). Privileges are granted in the migration: `inkframe_app`
 * can't change an owner, and `inkframe_system` can only read and change the schema
 * version and the time of the last edit.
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
    /** Sent by the client, so a repeated create request makes one document. */
    idempotencyKey: text(),
    createdAt: time().notNull().defaultNow(),
    updatedAt: time().notNull().defaultNow(),
    /** Set while the document is in the trash. */
    deletedAt: time(),
  },
  (table) => [
    // Nulls first, as in a plain `order by ... desc`, or the list can't use it.
    index('documents_owner_updated_idx').on(
      table.ownerId,
      table.updatedAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    uniqueIndex('documents_owner_idempotency_idx').on(table.ownerId, table.idempotencyKey),
    check('documents_schema_version_check', sql`schema_version >= 1`),
    pgPolicy('documents_select_own', { for: 'select', to: appRole, using: isOwner }),
    pgPolicy('documents_insert_own', { for: 'insert', to: appRole, withCheck: isOwner }),
    pgPolicy('documents_update_own', {
      for: 'update',
      to: appRole,
      using: isOwner,
      withCheck: isOwner,
    }),
    // Only from the trash, also if the code has a mistake.
    pgPolicy('documents_delete_own', {
      for: 'delete',
      to: appRole,
      using: sql`${isOwner} and deleted_at is not null`,
    }),
    pgPolicy('documents_select_system', { for: 'select', to: systemRole, using: sql`true` }),
    pgPolicy('documents_update_system', {
      for: 'update',
      to: systemRole,
      using: sql`true`,
      withCheck: sql`true`,
    }),
  ],
);

export { documents };
