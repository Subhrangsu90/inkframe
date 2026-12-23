import type {
  CreateDocumentBody,
  Document,
  DocumentList,
  ListDocumentsQuery,
  UpdateDocumentBody,
} from '@inkframe/contracts';
import { SCHEMA_VERSION } from '@inkframe-ui/model';
import { z } from 'zod';
import { can, type Action } from '../../access/can';
import { withUser, type Db, type Tx } from '../../common/config/db';
import ApiError from '../../common/utils/api-error';
import * as repository from './documents.repository';
import type { DocumentRow, Position } from './documents.repository';

const NOT_FOUND = 'This document does not exist.';

const toDocument = (row: DocumentRow): Document => ({
  id: row.id,
  title: row.title,
  schemaVersion: row.schemaVersion,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  deletedAt: row.deletedAt?.toISOString() ?? null,
});

const CursorParts = z.tuple([z.iso.datetime(), z.uuid()]);

const encodeCursor = (row: DocumentRow): string =>
  Buffer.from(JSON.stringify([row.updatedAt.toISOString(), row.id])).toString('base64url');

const decodeCursor = (cursor: string): Position => {
  try {
    const parts: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    const [updatedAt, id] = CursorParts.parse(parts);
    return { updatedAt: new Date(updatedAt), id };
  } catch {
    throw ApiError.badRequest('The cursor is not valid.');
  }
};

/** Postgres refuses a malformed id with an error, so it is caught here first. */
const checkId = (id: string): void => {
  if (!z.uuid().safeParse(id).success) throw ApiError.notFound(NOT_FOUND);
};

/**
 * What a signed-in person can do with documents. Only `open` says that a document
 * exists but isn't theirs; everything else answers 404 (product plan, 4.14).
 */
const createDocumentsService = (db: Db) => {
  /** The document, if this person may do `action` to it. */
  const findFor = async (tx: Tx, userId: string, id: string, action: Action) => {
    const row = await repository.findById(tx, id);
    return row && can({ id: userId }, action, row) ? row : undefined;
  };

  /** Checks access, then changes the document. `change` gets the row as it was. */
  const change = async (
    userId: string,
    id: string,
    action: Action,
    values: (row: DocumentRow) => Parameters<typeof repository.update>[2],
  ): Promise<Document> => {
    checkId(id);
    return withUser(db, userId, async (tx) => {
      const row = await findFor(tx, userId, id, action);
      const updated = row && (await repository.update(tx, id, values(row)));
      if (!updated) throw ApiError.notFound(NOT_FOUND);
      return toDocument(updated);
    });
  };

  return {
    /** With the same key, a repeated request returns the first document again. */
    create: (userId: string, { title }: CreateDocumentBody, key?: string): Promise<Document> =>
      withUser(db, userId, async (tx) => {
        const row =
          (await repository.insert(tx, {
            ownerId: userId,
            title,
            schemaVersion: SCHEMA_VERSION,
            idempotencyKey: key ?? null,
          })) ??
          (key && (await repository.findByIdempotencyKey(tx, userId, key)));
        if (!row) throw new Error('documents: the new row was not returned');
        return toDocument(row);
      }),

    list: (
      userId: string,
      { trashed, limit, cursor }: ListDocumentsQuery,
    ): Promise<DocumentList> => {
      const after = cursor === undefined ? undefined : decodeCursor(cursor);
      return withUser(db, userId, async (tx) => {
        // One more than asked for, to know if there is another page.
        const rows = await repository.list(tx, userId, { trashed, limit: limit + 1, after });
        const page = rows.slice(0, limit);
        const last = page.at(-1);
        return {
          items: page.map(toDocument),
          nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
        };
      });
    },

    open: async (userId: string, id: string): Promise<Document> => {
      checkId(id);
      return withUser(db, userId, async (tx) => {
        const row = await findFor(tx, userId, id, 'read');
        if (row) return toDocument(row);
        if (await repository.exists(tx, id)) {
          throw ApiError.forbidden('You do not have access to this document.', 'no_access');
        }
        throw ApiError.notFound(NOT_FOUND);
      });
    },

    rename: (userId: string, id: string, { title }: UpdateDocumentBody) =>
      change(userId, id, 'edit', () => ({ title, updatedAt: new Date() })),

    /** Repeating it keeps the first date, because the trash is emptied 30 days after it. */
    trash: (userId: string, id: string) =>
      change(userId, id, 'manage', (row) => ({ deletedAt: row.deletedAt ?? new Date() })),

    restore: (userId: string, id: string) =>
      change(userId, id, 'manage', () => ({ deletedAt: null })),
  };
};

type DocumentsService = ReturnType<typeof createDocumentsService>;

export { createDocumentsService };
export type { DocumentsService };
