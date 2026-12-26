import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '../../common/config/db';
import { documentImages, images } from './images.tables';

// Every query runs inside `withUser`, so row-level security limits it to images in
// documents this person may open.

type ImageRow = typeof images.$inferSelect;
type NewImage = { id: string; ownerId: string; storageKey: string };

/** False when the id is taken, also by an image this person can't see. */
const insert = async (tx: Tx, values: NewImage): Promise<boolean> => {
  const { rowCount } = await tx.insert(images).values(values).onConflictDoNothing();
  return rowCount === 1;
};

/** The document shows a new image. */
const show = async (tx: Tx, documentId: string, imageId: string): Promise<void> => {
  await tx.insert(documentImages).values({ documentId, imageId });
};

/** The document shows these too, as far as this person can already open them. */
const showReadable = async (tx: Tx, documentId: string, ids: string[]): Promise<void> => {
  await tx
    .insert(documentImages)
    .select(
      tx
        .select({
          documentId: sql<string>`${documentId}::uuid`.as('document_id'),
          imageId: images.id,
          createdAt: sql<Date>`now()`.as('created_at'),
        })
        .from(images)
        .where(inArray(images.id, ids)),
    )
    .onConflictDoNothing();
};

/** Which of these images the document shows. */
const findShown = async (tx: Tx, documentId: string, ids: string[]): Promise<string[]> => {
  const rows = await tx
    .select({ id: documentImages.imageId })
    .from(documentImages)
    .where(and(eq(documentImages.documentId, documentId), inArray(documentImages.imageId, ids)));
  return rows.map(({ id }) => id);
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

export { findById, findShown, insert, setChecked, show, showReadable };
export type { ImageRow };
