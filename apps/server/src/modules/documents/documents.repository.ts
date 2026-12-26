import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Tx } from '../../common/config/db';
import { documentUpdates } from '../collab/collab.tables';
import { documents } from './documents.tables';

// Every query runs inside `withUser`, so row-level security limits it to rows
// this person may see.

type DocumentRow = typeof documents.$inferSelect;
type NewDocument = Pick<
  DocumentRow,
  'ownerId' | 'folderId' | 'title' | 'schemaVersion' | 'idempotencyKey'
>;

/** Where a page of the list ended. */
interface Position {
  updatedAt: Date;
  id: string;
}

/** Returns undefined if this person already used the idempotency key. */
const insert = async (tx: Tx, values: NewDocument): Promise<DocumentRow | undefined> => {
  const [row] = await tx.insert(documents).values(values).onConflictDoNothing().returning();
  return row;
};

/** The first edit of a new document: its content, as a Yjs update. */
const insertContent = async (
  tx: Tx,
  { documentId, userId, update }: { documentId: string; userId: string; update: Uint8Array },
): Promise<void> => {
  await tx.insert(documentUpdates).values({ documentId, userId, update });
};

const findByIdempotencyKey = async (
  tx: Tx,
  ownerId: string,
  key: string,
): Promise<DocumentRow | undefined> => {
  const [row] = await tx
    .select()
    .from(documents)
    .where(and(eq(documents.ownerId, ownerId), eq(documents.idempotencyKey, key)));
  return row;
};

const findById = async (tx: Tx, id: string): Promise<DocumentRow | undefined> => {
  const [row] = await tx.select().from(documents).where(eq(documents.id, id));
  return row;
};

/** Whether a document exists at all, even one this person can't open. */
const exists = async (tx: Tx, id: string): Promise<boolean> => {
  const { rows } = await tx.execute<{ found: boolean }>(
    sql`select document_exists(${id}::uuid) as found`,
  );
  return rows[0]?.found === true;
};

const findMany = (tx: Tx, ids: string[]): Promise<DocumentRow[]> =>
  tx.select().from(documents).where(inArray(documents.id, ids));

/** All of one owner's documents, in the trash or not. */
const findAll = (tx: Tx, ownerId: string): Promise<DocumentRow[]> =>
  tx.select().from(documents).where(eq(documents.ownerId, ownerId));

/** One owner's documents, newest change first. All of them, or those in one folder. */
const list = (
  tx: Tx,
  ownerId: string,
  {
    trashed,
    folderId,
    limit,
    after,
  }: { trashed: boolean; folderId?: string; limit: number; after?: Position },
): Promise<DocumentRow[]> =>
  tx
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.ownerId, ownerId),
        trashed ? isNotNull(documents.deletedAt) : isNull(documents.deletedAt),
        folderId === undefined ? undefined : eq(documents.folderId, folderId),
        after &&
          sql`(${documents.updatedAt}, ${documents.id}) < (${after.updatedAt.toISOString()}::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(documents.updatedAt), desc(documents.id))
    .limit(limit);

const update = async (
  tx: Tx,
  id: string,
  values: Partial<Pick<DocumentRow, 'title' | 'folderId' | 'updatedAt' | 'deletedAt'>>,
): Promise<DocumentRow | undefined> => {
  const [row] = await tx.update(documents).set(values).where(eq(documents.id, id)).returning();
  return row;
};

/** `ids` as one value: there can be more of them than a query may have parameters. */
const isOneOf = (ids: string[]) => sql`${documents.id} = any(${sql.param(ids)}::uuid[])`;

/** Returns the ids of those that were not in the trash yet. */
const trashMany = async (tx: Tx, ids: string[]): Promise<string[]> => {
  const rows = await tx
    .update(documents)
    .set({ deletedAt: new Date() })
    .where(and(isOneOf(ids), isNull(documents.deletedAt)))
    .returning({ id: documents.id });
  return rows.map(({ id }) => id);
};

/** Returns the ids of those it moved. Leaves out what is in the trash. */
const moveMany = async (tx: Tx, ids: string[], folderId: string | null): Promise<string[]> => {
  const rows = await tx
    .update(documents)
    .set({ folderId })
    .where(and(isOneOf(ids), isNull(documents.deletedAt)))
    .returning({ id: documents.id });
  return rows.map(({ id }) => id);
};

/**
 * Takes everything out of these folders, to the trash. Returns the ids of those that were
 * not there yet.
 */
const trashFolders = async (tx: Tx, folderIds: string[]): Promise<string[]> => {
  const isInThem = inArray(documents.folderId, folderIds);
  const rows = await tx
    .update(documents)
    .set({ folderId: null, deletedAt: new Date() })
    .where(and(isInThem, isNull(documents.deletedAt)))
    .returning({ id: documents.id });
  await tx.update(documents).set({ folderId: null }).where(isInThem);
  return rows.map(({ id }) => id);
};

/**
 * For good, with everything that belongs to them. Leaves out what is not in the trash,
 * also when it was restored a moment ago. Returns the ids of those it deleted.
 */
const deleteTrashed = async (tx: Tx, ids: string[]): Promise<string[]> => {
  const rows = await tx
    .delete(documents)
    .where(and(isOneOf(ids), isNotNull(documents.deletedAt)))
    .returning({ id: documents.id });
  return rows.map(({ id }) => id);
};

export {
  deleteTrashed,
  exists,
  findAll,
  findById,
  findByIdempotencyKey,
  findMany,
  insert,
  insertContent,
  list,
  moveMany,
  trashFolders,
  trashMany,
  update,
};
export type { DocumentRow, Position };
