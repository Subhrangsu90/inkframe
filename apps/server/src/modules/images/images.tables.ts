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
import { documents } from '../documents/documents.tables';

const time = () => timestamp({ withTimezone: true, precision: 3 });

/** Row-level security of `documents` applies in here too, so this follows who may open one. */
const canOpen = sql`exists (select 1 from documents where documents.id = images.document_id)`;
const isMine = sql`owner_id = ${currentUserId}`;

/**
 * One row for each image, made before its file is sent. The row stays when its
 * document or its owner is deleted, or nobody would know that the file is still
 * there. Nothing opens it then, and the clean-up of Phase 2 finds it.
 */
const images = pgTable(
  'images',
  {
    /** Made by the app. */
    id: uuid().primaryKey(),
    /** Who added it. */
    ownerId: text().references(() => user.id, { onDelete: 'set null' }),
    documentId: uuid().references(() => documents.id, { onDelete: 'set null' }),
    storageKey: text().notNull().unique('images_storage_key_unique'),
    /** Null until the file is there and was checked. Then they say what it is. */
    type: text(),
    size: integer(),
    createdAt: time().notNull().defaultNow(),
  },
  (table) => [
    index('images_document_idx').on(table.documentId),
    index('images_owner_idx').on(table.ownerId),
    check('images_checked_together', sql`(type is null) = (size is null)`),
    pgPolicy('images_select_readable', { for: 'select', to: appRole, using: canOpen }),
    pgPolicy('images_insert_own', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${isMine} and ${canOpen}`,
    }),
    pgPolicy('images_update_own', {
      for: 'update',
      to: appRole,
      using: isMine,
      withCheck: isMine,
    }),
  ],
);

export { images };
