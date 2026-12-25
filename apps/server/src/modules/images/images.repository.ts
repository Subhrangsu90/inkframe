import { and, eq, isNull } from 'drizzle-orm';
import type { Tx } from '../../common/config/db';
import { images } from './images.tables';

// Every query runs inside `withUser`, so row-level security limits it to images in
// documents this person may open.

type ImageRow = typeof images.$inferSelect;
type NewImage = { id: string; ownerId: string; documentId: string; storageKey: string };

/** Does nothing when the id is taken, also by an image this person can't see. */
const insert = async (tx: Tx, values: NewImage): Promise<void> => {
  await tx.insert(images).values(values).onConflictDoNothing();
};

const findById = async (tx: Tx, id: string): Promise<ImageRow | undefined> => {
  const [row] = await tx.select().from(images).where(eq(images.id, id));
  return row;
};

/** Says that the file is there and what it is. Only the first time counts. */
const setChecked = async (
  tx: Tx,
  id: string,
  file: { type: string; size: number },
): Promise<void> => {
  await tx
    .update(images)
    .set(file)
    .where(and(eq(images.id, id), isNull(images.type)));
};

export { findById, insert, setChecked };
export type { ImageRow };
