import { sql } from 'drizzle-orm';
import {
  bigint,
  customType,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { systemRole } from '../../common/config/rls';
import { documents } from '../documents/documents.tables';

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/**
 * Edits that are stored but not merged yet (product plan, section 4.4). Rows are
 * only added, never changed. `seq` is given out before its transaction commits,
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
  ],
);

export { documentUpdates };
