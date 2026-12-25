import { SCHEMA_VERSION } from '@nib0-ui/model';
import { createYDoc, migrateYDoc } from '@nib0-ui/model/ydoc';
import { and, eq, lt, sql } from 'drizzle-orm';
import { applyUpdate, encodeStateAsUpdate, encodeStateVector } from 'yjs';
import type { Db, Tx } from '../../common/config/db';
import { documents } from '../documents/documents.tables';
import { mergeUpdates, type InvalidDocument, type Schema } from './collab.merge';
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

/** In the user column of the edit that upgrades a document. Never a real id. */
const UPGRADE_USER = 'system:upgrade';

/** One merge or upgrade at a time for each document, until the transaction ends. */
const lockDocument = (tx: Tx, documentId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${documentId}, 0))`);

const findSchemaVersion = async (tx: Tx, documentId: string): Promise<number | undefined> => {
  const [row] = await tx
    .select({ schemaVersion: documents.schemaVersion })
    .from(documents)
    .where(eq(documents.id, documentId));
  return row?.schemaVersion;
};

/**
 * The merged state, then every edit that still waits. One statement, so both are
 * from the same moment: with two, a merge that finishes in between would hide the
 * edits it moved.
 */
const loadUpdates = async (db: Db | Tx, documentId: string): Promise<Uint8Array[]> => {
  const { rows } = await db.execute<{ update: Buffer }>(sql`
    select state as "update" from document_states where document_id = ${documentId}
    union all
    (select "update" from document_updates where document_id = ${documentId} order by seq)
  `);
  return rows.map(({ update }) => update);
};

/** `db` is connected as `inkframe_system`. */
const createCollabRepository = (db: Db, schema: Schema = { version: SCHEMA_VERSION }) => ({
  /**
   * Stores the updates in the order given, and notes when the document was last
   * edited. One statement, so either all of it is stored or none. While someone
   * types, the time is written only every few seconds.
   */
  append: async (documentId: string, updates: NewUpdate[]): Promise<void> => {
    try {
      const added = db.$with('added').as(
        db
          .insert(documentUpdates)
          .values(updates.map(({ userId, update }) => ({ documentId, userId, update })))
          .returning({ seq: documentUpdates.seq }),
      );
      await db
        .with(added)
        .update(documents)
        .set({ updatedAt: sql`now()` })
        .where(
          and(
            eq(documents.id, documentId),
            lt(documents.updatedAt, sql`now() - interval '5 seconds'`),
          ),
        );
    } catch (error) {
      if (isDocumentGone(error)) throw new DocumentGoneError();
      throw error;
    }
  },

  /** Everything that is stored of the document. */
  load: (documentId: string): Promise<Uint8Array[]> => loadUpdates(db, documentId),

  /**
   * Upgrades a document to a newer schema version. Returns the Yjs update with the
   * changes, for a copy that is open in memory. Disconnect older tabs first.
   */
  upgrade: (documentId: string, to: number): Promise<Uint8Array> =>
    db.transaction(async (tx) => {
      await lockDocument(tx, documentId);
      const from = await findSchemaVersion(tx, documentId);
      if (from === undefined) throw new DocumentGoneError();
      // Someone else was faster.
      if (from >= to) return EMPTY_STATE;

      const ydoc = createYDoc();
      try {
        for (const update of await loadUpdates(tx, documentId)) applyUpdate(ydoc, update);
        const before = encodeStateVector(ydoc);
        let changed = false;
        ydoc.on('update', () => void (changed = true));
        migrateYDoc(ydoc, from, to, schema.migrations);
        const update = changed ? encodeStateAsUpdate(ydoc, before) : EMPTY_STATE;
        if (changed) {
          await tx.insert(documentUpdates).values({ documentId, userId: UPGRADE_USER, update });
        }
        await tx.update(documents).set({ schemaVersion: to }).where(eq(documents.id, documentId));
        return update;
      } finally {
        ydoc.destroy();
      }
    }),

  /** Moves the waiting edits into the merged state and refreshes the copies for reading. */
  merge: async (documentId: string): Promise<MergeResult> => {
    try {
      return await db.transaction(async (tx): Promise<MergeResult> => {
        await lockDocument(tx, documentId);
        const waiting = await tx
          .select({ seq: documentUpdates.seq, update: documentUpdates.update })
          .from(documentUpdates)
          .where(eq(documentUpdates.documentId, documentId))
          .orderBy(documentUpdates.seq);
        if (waiting.length === 0) return { status: 'nothing_waits' };
        const version = await findSchemaVersion(tx, documentId);
        if (version === undefined) return { status: 'gone' };

        const [current] = await tx
          .select({ state: documentStates.state, heldAt: documentStates.heldAt })
          .from(documentStates)
          .where(eq(documentStates.documentId, documentId));
        const merged = mergeUpdates(
          [...(current ? [current.state] : []), ...waiting.map(({ update }) => update)],
          version,
          schema,
        );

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

export { createCollabRepository, DocumentGoneError, EMPTY_STATE };
export type { CollabRepository, MergeResult, NewUpdate };
