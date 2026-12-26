import { eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../common/config/db';
import ApiError from '../../common/utils/api-error';
import { folders } from './folders.tables';

// Every query runs inside `withUser`, so row-level security limits it to this
// person's folders.

type FolderRow = typeof folders.$inferSelect;

/**
 * Until the transaction ends, nobody else changes where this person's folders are or puts
 * something in them. Two moves at once could otherwise make a circle.
 */
const lock = (tx: Tx, ownerId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`folders:${ownerId}`}, 0))`);

const notFound = () => ApiError.notFound('This folder does not exist.', 'folder_not_found');

/** Before something is put in a folder, or in none. The folder stays until the end. */
const lockAndCheck = async (tx: Tx, ownerId: string, folderId: string | null): Promise<void> => {
  await lock(tx, ownerId);
  if (folderId === null) return;
  const found = await tx.select({ id: folders.id }).from(folders).where(eq(folders.id, folderId));
  if (found.length === 0) throw notFound();
};

const list = (tx: Tx, ownerId: string): Promise<FolderRow[]> =>
  tx.select().from(folders).where(eq(folders.ownerId, ownerId));

const insert = async (
  tx: Tx,
  values: Pick<FolderRow, 'ownerId' | 'parentId' | 'name'>,
): Promise<FolderRow> => {
  const [row] = await tx.insert(folders).values(values).returning();
  if (!row) throw new Error('folders: the new row was not returned');
  return row;
};

const update = async (
  tx: Tx,
  id: string,
  values: Partial<Pick<FolderRow, 'parentId' | 'name'>>,
): Promise<void> => {
  await tx.update(folders).set(values).where(eq(folders.id, id));
};

const deleteMany = async (tx: Tx, ids: string[]): Promise<void> => {
  await tx.delete(folders).where(inArray(folders.id, ids));
};

export { deleteMany, insert, list, lock, lockAndCheck, notFound, update };
export type { FolderRow };
