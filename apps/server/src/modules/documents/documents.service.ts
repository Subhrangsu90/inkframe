import type {
  ChangedDocuments,
  CreateDocumentBody,
  Document,
  DocumentList,
  DocumentsBody,
  ListDocumentsQuery,
  MoveDocumentsBody,
  UpdateDocumentBody,
} from '@nib0/contracts';
import { SCHEMA_VERSION } from '@nib0-ui/model';
import { z } from 'zod';
import { can, type Action } from '../../access/can';
import { withUser, type Db, type Tx } from '../../common/config/db';
import ApiError from '../../common/utils/api-error';
import { log } from '../../common/utils/logger';
import { mergeUpdates } from '../collab/collab.merge';
import { lockAndCheck } from '../folders/folders.repository';
import { showReadable } from '../images/images.repository';
import { currentContent, readContent, type NewContent } from './documents.content';
import * as repository from './documents.repository';
import type { DocumentRow, Position } from './documents.repository';

const NOT_FOUND = 'This document does not exist.';
const MAX_TITLE_LENGTH = 255;

const toDocument = (row: DocumentRow): Document => ({
  id: row.id,
  title: row.title,
  folderId: row.folderId,
  schemaVersion: row.schemaVersion,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  deletedAt: row.deletedAt?.toISOString() ?? null,
});

/** Cut to the longest name there can be, but never in the middle of an emoji. */
const copyTitle = (title: string): string =>
  `Copy of ${title || 'Untitled document'}`
    .slice(0, MAX_TITLE_LENGTH)
    .replace(/[\uD800-\uDBFF]$/, '');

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

interface DocumentsOptions {
  /** Called after a change that affects who may read or edit the document. */
  onAccessChange?: (documentId: string) => void;
  /** Every stored edit of a document, for a copy of it. It doesn't check access. */
  loadUpdates?: (documentId: string) => Promise<Uint8Array[]>;
}

/**
 * What a signed-in person can do with documents. Only `open` says that a document
 * exists but isn't theirs; everything else answers 404 (product plan, 4.14).
 */
const createDocumentsService = (
  db: Db,
  {
    onAccessChange = () => undefined,
    loadUpdates = () => Promise.reject(new Error('documents: loadUpdates is not set')),
  }: DocumentsOptions = {},
) => {
  /** The document, if this person may do `action` to it. */
  const findFor = async (tx: Tx, userId: string, id: string, action: Action) => {
    const row = await repository.findById(tx, id);
    return row && can({ id: userId }, action, row) ? row : undefined;
  };

  /** The document for someone who opens it by its id, or the reason they can't. */
  const findToOpen = async (userId: string, id: string): Promise<DocumentRow> => {
    checkId(id);
    return withUser(db, userId, async (tx) => {
      const row = await findFor(tx, userId, id, 'read');
      if (row) return row;
      if (await repository.exists(tx, id)) {
        throw ApiError.forbidden('You do not have access to this document.', 'no_access');
      }
      throw ApiError.notFound(NOT_FOUND);
    });
  };

  /** Checks access, then changes the document. `values` gets the row as it was. */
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

  /**
   * The document, its content and its images are there together, or nothing is. With the
   * same key, a repeated request returns the first document again.
   */
  const add = async (
    tx: Tx,
    userId: string,
    {
      title,
      folderId,
      content,
      key,
    }: { title: string; folderId: string | null; content?: NewContent; key?: string },
  ): Promise<Document> => {
    const row = await repository.insert(tx, {
      ownerId: userId,
      folderId,
      title,
      schemaVersion: SCHEMA_VERSION,
      idempotencyKey: key ?? null,
    });
    if (!row) {
      const earlier = key && (await repository.findByIdempotencyKey(tx, userId, key));
      if (!earlier) throw new Error('documents: the new row was not returned');
      return toDocument(earlier);
    }
    if (content) {
      const { update, imageIds } = content;
      await repository.insertContent(tx, { documentId: row.id, userId, update });
      if (imageIds.length > 0) await showReadable(tx, row.id, imageIds);
    }
    return toDocument(row);
  };

  /** Changes those of the documents this person may manage, and says which. */
  const workOnMany = (
    userId: string,
    which: DocumentsBody,
    work: (tx: Tx, ids: string[]) => Promise<string[]>,
  ): Promise<string[]> =>
    withUser(db, userId, async (tx) => {
      const rows =
        'all' in which
          ? await repository.findAll(tx, userId)
          : await repository.findMany(tx, which.ids);
      const allowed = rows.filter((row) => can({ id: userId }, 'manage', row));
      return work(
        tx,
        allowed.map(({ id }) => id),
      );
    });

  /** The same, for changes that affect who may read or edit them. */
  const changeMany = async (...args: Parameters<typeof workOnMany>): Promise<ChangedDocuments> => {
    const ids = await workOnMany(...args);
    for (const id of ids) onAccessChange(id);
    return { ids };
  };

  return {
    create: async (
      userId: string,
      { title, folderId, content }: CreateDocumentBody,
      key?: string,
    ): Promise<Document> => {
      const newContent = content && readContent(content);
      return withUser(db, userId, async (tx) => {
        await lockAndCheck(tx, userId, folderId);
        return add(tx, userId, { title, folderId, content: newContent, key });
      });
    },

    /**
     * A new document in the same folder with the same content, as it is stored now. Made from
     * the text and not from the edits, which may still describe text that was deleted.
     */
    duplicate: async (userId: string, id: string, key?: string): Promise<Document> => {
      checkId(id);
      const findOriginal = async (tx: Tx): Promise<DocumentRow> => {
        const row = await findFor(tx, userId, id, 'read');
        if (!row || row.deletedAt) throw ApiError.notFound(NOT_FOUND);
        return row;
      };
      const original = await withUser(db, userId, findOriginal);
      const merged = mergeUpdates(await loadUpdates(original.id), original.schemaVersion);
      if (!merged.ok) {
        log.warn('a document could not be copied', { reason: merged.reason });
        throw ApiError.unavailable();
      }
      const content = readContent(currentContent(merged.json as Record<string, unknown>));
      return withUser(db, userId, async (tx) => {
        // First, so that its folder can't go in between.
        await lockAndCheck(tx, userId, null);
        const { title, folderId, schemaVersion } = await findOriginal(tx);
        // Upgraded in between, so the edits may not be what they were taken for.
        if (schemaVersion !== original.schemaVersion) throw ApiError.unavailable();
        return add(tx, userId, { title: copyTitle(title), folderId, content, key });
      });
    },

    list: (
      userId: string,
      { limit, cursor, ...which }: ListDocumentsQuery,
    ): Promise<DocumentList> => {
      const after = cursor === undefined ? undefined : decodeCursor(cursor);
      return withUser(db, userId, async (tx) => {
        // One more than asked for, to know if there is another page.
        const rows = await repository.list(tx, userId, { ...which, limit: limit + 1, after });
        const page = rows.slice(0, limit);
        const last = page.at(-1);
        return {
          items: page.map(toDocument),
          nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
        };
      });
    },

    open: async (userId: string, id: string): Promise<Document> =>
      toDocument(await findToOpen(userId, id)),

    /**
     * For a live connection. A document in the trash can be read, but not edited.
     * `documentId` is the id as stored: the same id in capitals would open a second
     * live copy of the document.
     */
    access: async (
      userId: string,
      id: string,
    ): Promise<{ documentId: string; canEdit: boolean; schemaVersion: number }> => {
      const row = await findToOpen(userId, id);
      const canEdit = can({ id: userId }, 'edit', row) && row.deletedAt === null;
      return { documentId: row.id, canEdit, schemaVersion: row.schemaVersion };
    },

    /**
     * For what belongs to a document, such as its images. Nothing in the trash can be
     * edited. Someone without access is told that there is nothing here.
     */
    findToEdit: async (userId: string, id: string): Promise<{ documentId: string }> => {
      checkId(id);
      const row = await withUser(db, userId, (tx) => findFor(tx, userId, id, 'edit'));
      if (!row || row.deletedAt) throw ApiError.notFound(NOT_FOUND);
      return { documentId: row.id };
    },

    /** A new name is an edit. Another folder isn't, and only its owner decides that. */
    update: async (
      userId: string,
      id: string,
      { title, folderId }: UpdateDocumentBody,
    ): Promise<Document> => {
      checkId(id);
      return withUser(db, userId, async (tx) => {
        const row = await findFor(tx, userId, id, folderId === undefined ? 'edit' : 'manage');
        if (!row) throw ApiError.notFound(NOT_FOUND);
        if (folderId !== undefined) await lockAndCheck(tx, userId, folderId);
        const updated = await repository.update(tx, id, {
          folderId,
          ...(title !== undefined && { title, updatedAt: new Date() }),
        });
        if (!updated) throw ApiError.notFound(NOT_FOUND);
        return toDocument(updated);
      });
    },

    moveMany: async (
      userId: string,
      { ids, folderId }: MoveDocumentsBody,
    ): Promise<ChangedDocuments> => ({
      ids: await workOnMany(userId, { ids }, async (tx, allowed) => {
        await lockAndCheck(tx, userId, folderId);
        return repository.moveMany(tx, allowed, folderId);
      }),
    }),

    /** Repeating it keeps the first date, because the trash is emptied 30 days after it. */
    trash: async (userId: string, id: string): Promise<Document> => {
      const document = await change(userId, id, 'manage', (row) => ({
        deletedAt: row.deletedAt ?? new Date(),
      }));
      onAccessChange(document.id);
      return document;
    },

    restore: async (userId: string, id: string): Promise<Document> => {
      const document = await change(userId, id, 'manage', () => ({ deletedAt: null }));
      onAccessChange(document.id);
      return document;
    },

    trashMany: (userId: string, which: DocumentsBody): Promise<ChangedDocuments> =>
      changeMany(userId, which, repository.trashMany),

    /** For good. Only what is in the trash. */
    deleteMany: (userId: string, which: DocumentsBody): Promise<ChangedDocuments> =>
      changeMany(userId, which, repository.deleteTrashed),
  };
};

type DocumentsService = ReturnType<typeof createDocumentsService>;

export { createDocumentsService };
export type { DocumentsService };
