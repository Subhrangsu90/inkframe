import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../common/config/db';
import { mergeUpdates, type InvalidDocument } from './collab.merge';
import { documentContent, documentStates, documentUpdates } from './collab.tables';

interface NewUpdate {
  userId: string;
  /** A Yjs update. */
  update: Uint8Array;
}

type MergeResult =
  | { status: 'merged' | 'nothing_waits' | 'gone' }
  | { status: 'held'; reason: InvalidDocument['reason']; isNew: boolean };

/** The document no longer exists, so storing its edits can never succeed. */
class DocumentGoneError extends Error {
  override readonly name = 'DocumentGoneError';
}

const FOREIGN_KEY_VIOLATION = '23503';
const isDocumentGone = (error: unknown): boolean =>
  (error as { cause?: { code?: string } }).cause?.code === FOREIGN_KEY_VIOLATION;

/** A Yjs update with nothing in it. */
const EMPTY_STATE = Uint8Array.of(0, 0);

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
      if (isDocumentGone(error)) throw new DocumentGoneError();
      throw error;
    }
  },

  /**
   * The merged state, then every edit that still waits. One statement, so both
   * are from the same moment: with two, a merge that finishes in between would
   * hide the edits it moved.
   */
  load: async (documentId: string): Promise<Uint8Array[]> => {
    const { rows } = await db.execute<{ update: Buffer }>(sql`
      select state as "update" from document_states where document_id = ${documentId}
      union all
      (select "update" from document_updates where document_id = ${documentId} order by seq)
    `);
    return rows.map(({ update }) => update);
  },

  /** Moves the waiting edits into the merged state and refreshes the copies for reading. */
  merge: async (documentId: string): Promise<MergeResult> => {
    try {
      return await db.transaction(async (tx): Promise<MergeResult> => {
        // One merge at a time for each document, until this transaction ends.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${documentId}, 0))`);
        const waiting = await tx
          .select({ seq: documentUpdates.seq, update: documentUpdates.update })
          .from(documentUpdates)
          .where(eq(documentUpdates.documentId, documentId))
          .orderBy(documentUpdates.seq);
        if (waiting.length === 0) return { status: 'nothing_waits' };

        const [current] = await tx
          .select({ state: documentStates.state, heldAt: documentStates.heldAt })
          .from(documentStates)
          .where(eq(documentStates.documentId, documentId));
        const merged = mergeUpdates([
          ...(current ? [current.state] : []),
          ...waiting.map(({ update }) => update),
        ]);

        if (!merged.ok) {
          await tx
            .insert(documentStates)
            .values({ documentId, state: EMPTY_STATE, heldAt: sql`now()` })
            .onConflictDoUpdate({ target: documentStates.documentId, set: { heldAt: sql`now()` } });
          return { status: 'held', reason: merged.reason, isNew: !current?.heldAt };
        }

        const { state, json, plainText } = merged;
        const newState = { state, mergedAt: sql`now()`, heldAt: null };
        await tx
          .insert(documentStates)
          .values({ documentId, ...newState })
          .onConflictDoUpdate({ target: documentStates.documentId, set: newState });
        await tx
          .insert(documentContent)
          .values({ documentId, json, plainText })
          .onConflictDoUpdate({ target: documentContent.documentId, set: { json, plainText } });
        // Exactly the rows read above. An edit with a lower `seq` may be committed
        // only now, and "everything up to" would delete it unmerged.
        const seqs = waiting.map(({ seq }) => seq);
        await tx
          .delete(documentUpdates)
          .where(sql`${documentUpdates.seq} = any(${sql.param(seqs)}::bigint[])`);
        return { status: 'merged' };
      });
    } catch (error) {
      if (isDocumentGone(error)) return { status: 'gone' };
      throw error;
    }
  },

  /**
   * Documents with an edit that has waited for more than a minute, the oldest
   * first. One that is held back is tried again after an hour, or by its next edit.
   */
  findUnmerged: async (limit = 1_000): Promise<string[]> => {
    const { rows } = await db.execute<{ id: string }>(sql`
      select u.document_id as id
      from document_updates u
      left join document_states s on s.document_id = u.document_id
      where u.created_at < now() - interval '1 minute'
        and (s.held_at is null or s.held_at < now() - interval '1 hour')
      group by u.document_id
      order by min(u.created_at)
      limit ${limit}
    `);
    return rows.map(({ id }) => id);
  },
});

type CollabRepository = ReturnType<typeof createCollabRepository>;

export { createCollabRepository, DocumentGoneError };
export type { CollabRepository, MergeResult, NewUpdate };
