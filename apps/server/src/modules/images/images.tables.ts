import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { appRole, currentUserId } from '../../common/config/rls';
import { user } from '../auth/auth.tables';
import { documents } from '../documents/documents.tables';

const time = () => timestamp({ withTimezone: true, precision: 3 });

// Row-level security of the tables these read applies in here too, so they follow who
// may open a document.
const isShown = sql`exists (select 1 from document_images where document_images.image_id = images.id)`;
const isInOldDocument = sql`exists (select 1 from documents where documents.id = images.document_id)`;
const isMine = sql`owner_id = ${currentUserId}`;

/**
 * One row for each image, made before its file is sent. The row stays when its last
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
    /**
     * Not used any more: `document_images` says where an image is shown. The server
     * that ran before that table still filled it during the deploy, so what it wrote
     * is copied once more before the column goes.
     */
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
    pgPolicy('images_select_readable', {
      for: 'select',
      to: appRole,
      using: sql`${isShown} or ${isInOldDocument}`,
    }),
    pgPolicy('images_insert_own', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${isMine} and (document_id is null or ${isInOldDocument})`,
    }),
    pgPolicy('images_update_own', {
      for: 'update',
      to: appRole,
      using: isMine,
      withCheck: isMine,
    }),
  ],
);

/**
 * Which documents show which images. A pasted image belongs to both documents, so
 * deleting one of them leaves it in the other.
 *
 * Rows are only made when a browser asks for them, and never from what a document
 * says. Otherwise writing down the id of someone else's image would be enough to see it.
 */
const documentImages = pgTable(
  'document_images',
  {
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    imageId: uuid()
      .notNull()
      .references(() => images.id, { onDelete: 'cascade' }),
    createdAt: time().notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.documentId, table.imageId] }),
    index('document_images_image_idx').on(table.imageId),
    pgPolicy('document_images_select_readable', {
      for: 'select',
      to: appRole,
      using: sql`exists (select 1 from documents where documents.id = document_images.document_id)`,
    }),
    // A function, because the policy of `images` reads this table: Postgres refuses
    // two policies that ask each other.
    pgPolicy('document_images_insert_own', {
      for: 'insert',
      to: appRole,
      withCheck: sql`exists (select 1 from documents where documents.id = document_images.document_id and documents.owner_id = ${currentUserId}) and can_open_image(image_id)`,
    }),
  ],
);

export { documentImages, images };
