import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Tx } from '../../common/config/db';
import { documents } from './documents.tables';

// Every query runs inside `withUser`, so row-level security limits it to rows
// this person may see.

type DocumentRow = typeof documents.$inferSelect;
type NewDocument = Pick<DocumentRow, 'ownerId' | 'title' | 'schemaVersion' | 'idempotencyKey'>;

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

/** One owner's documents, newest change first. */
const list = (
  tx: Tx,
  ownerId: string,
  { trashed, limit, after }: { trashed: boolean; limit: number; after?: Position },
): Promise<DocumentRow[]> =>
  tx
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.ownerId, ownerId),
        trashed ? isNotNull(documents.deletedAt) : isNull(documents.deletedAt),
        after &&
          sql`(${documents.updatedAt}, ${documents.id}) < (${after.updatedAt.toISOString()}::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(documents.updatedAt), desc(documents.id))
    .limit(limit);

const update = async (
  tx: Tx,
  id: string,
  values: Partial<Pick<DocumentRow, 'title' | 'updatedAt' | 'deletedAt'>>,
): Promise<DocumentRow | undefined> => {
  const [row] = await tx.update(documents).set(values).where(eq(documents.id, id)).returning();
  return row;
};

export { exists, findById, findByIdempotencyKey, insert, list, update };
export type { DocumentRow, Position };
