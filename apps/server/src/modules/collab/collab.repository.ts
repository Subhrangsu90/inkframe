import { eq } from 'drizzle-orm';
import type { Db } from '../../common/config/db';
import { documentUpdates } from './collab.tables';

interface NewUpdate {
  userId: string;
  /** A Yjs update. */
  update: Uint8Array;
}

/** The document no longer exists, so storing its edits can never succeed. */
class DocumentGoneError extends Error {
  override readonly name = 'DocumentGoneError';
}

const FOREIGN_KEY_VIOLATION = '23503';

/** `db` is connected as `inkframe_system`. */
const createCollabRepository = (db: Db) => ({
  /**
   * Stores the updates in the order given. One statement, so either all of them
   * are stored or none.
   */
  append: async (documentId: string, updates: NewUpdate[]): Promise<void> => {
    try {
      await db
        .insert(documentUpdates)
        .values(updates.map(({ userId, update }) => ({ documentId, userId, update })));
    } catch (error) {
      const { cause } = error as { cause?: { code?: string } };
      if (cause?.code === FOREIGN_KEY_VIOLATION) throw new DocumentGoneError();
      throw error;
    }
  },

  /** Every edit of the document. Yjs needs no order, but this one is the cheapest to apply. */
  load: async (documentId: string): Promise<Uint8Array[]> => {
    const rows = await db
      .select({ update: documentUpdates.update })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, documentId))
      .orderBy(documentUpdates.seq);
    return rows.map(({ update }) => update);
  },
});

type CollabRepository = ReturnType<typeof createCollabRepository>;

export { createCollabRepository, DocumentGoneError };
export type { CollabRepository, NewUpdate };
