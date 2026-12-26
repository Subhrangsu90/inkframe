import { sql } from 'drizzle-orm';
import {
  bigint,
  customType,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { appRole, currentUserId, systemRole } from '../../common/config/rls';
import { documents } from '../documents/documents.tables';

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/**
 * Edits that are stored but not merged yet (product plan, section 4.4). Rows are
 * only added, never changed, and removed once they are merged. `seq` is given out before its transaction commits,
 * so a lower number can appear after a higher one: never read or delete "up to"
 * a number.
 */
const documentUpdates = pgTable(
  'document_updates',
  {
    seq: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    /** A Yjs update. */
    update: bytea().notNull(),
    /**
     * Who made the edit. Not a foreign key: rows from several people are stored
     * together, and one deleted account must not stop the others' edits.
     */
    userId: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index('document_updates_document_idx').on(table.documentId, table.seq),
    // The first edit of a document that is created with content.
    pgPolicy('document_updates_insert_own', {
      for: 'insert',
      to: appRole,
      withCheck: sql`user_id = ${currentUserId} and exists (select 1 from documents where documents.id = document_updates.document_id and documents.owner_id = ${currentUserId})`,
    }),
    // The write queue stores edits from several people at once, so it acts for no
    // single person. It checks each one's access before it accepts their edit.
    pgPolicy('document_updates_insert_system', {
      for: 'insert',
      to: systemRole,
      withCheck: sql`true`,
    }),
    // To open a document for live editing, after the person's access is checked.
    pgPolicy('document_updates_select_system', {
      for: 'select',
      to: systemRole,
      using: sql`true`,
    }),
    // The merge job, for the rows it has merged.
    pgPolicy('document_updates_delete_system', {
      for: 'delete',
      to: systemRole,
      using: sql`true`,
    }),
  ],
);

/** The merge job may add and replace rows. Nobody else has access yet. */
const systemPolicies = (table: string) => [
  pgPolicy(`${table}_select_system`, { for: 'select', to: systemRole, using: sql`true` }),
  pgPolicy(`${table}_insert_system`, { for: 'insert', to: systemRole, withCheck: sql`true` }),
  pgPolicy(`${table}_update_system`, {
    for: 'update',
    to: systemRole,
    using: sql`true`,
    withCheck: sql`true`,
  }),
];

const documentId = () =>
  uuid()
    .primaryKey()
    .references(() => documents.id, { onDelete: 'cascade' });

/**
 * The merged edits of a document. It is complete only together with every row
 * still in `document_updates`.
 */
const documentStates = pgTable(
  'document_states',
  {
    documentId: documentId(),
    /** One Yjs update. */
    state: bytea().notNull(),
    mergedAt: timestamp({ withTimezone: true, precision: 3 }),
    /**
     * Set while the waiting edits would make the document invalid. They stay
     * where they are, and `state` stays the last good one.
     */
    heldAt: timestamp({ withTimezone: true, precision: 3 }),
  },
  () => systemPolicies('document_states'),
);

/** Copies for reading, made from `document_states`. Can be rebuilt at any time. */
const documentContent = pgTable(
  'document_content',
  {
    documentId: documentId(),
    /** ProseMirror JSON. */
    json: jsonb().notNull(),
    plainText: text().notNull(),
  },
  () => systemPolicies('document_content'),
);

export { documentContent, documentStates, documentUpdates };
