import * as z from 'zod/mini';
import { Name } from './name';

/** A document without its text. Dates are ISO strings in UTC. */
export const Document = z.object({
  id: z.uuid(),
  /** Empty for an untitled document. */
  title: z.string(),
  /** The folder it is in, or null. A document in the trash keeps it. */
  folderId: z.nullable(z.uuid()),
  schemaVersion: z.int().check(z.positive()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** When it was moved to the trash, or null. */
  deletedAt: z.nullable(z.iso.datetime()),
});
export type Document = z.infer<typeof Document>;

/** The largest request that creates a document with content. */
export const MAX_CONTENT_BYTES = 5 * 1024 * 1024;

/** What a new document holds. The server upgrades and checks it. */
export const DocumentContent = z.object({
  /** The document schema that `body` is written in. */
  schemaVersion: z.int().check(z.positive()),
  /** ProseMirror JSON. */
  body: z.record(z.string(), z.unknown()),
});
export type DocumentContent = z.infer<typeof DocumentContent>;

/** `POST /v1/documents`, with an optional `Idempotency-Key` header. */
export const CreateDocumentBody = z.object({
  title: z._default(Name, ''),
  /** 404 `folder_not_found` when it is gone. */
  folderId: z._default(z.nullable(z.uuid()), null),
  /** Without it the document is empty. What the server can't read is 400 `invalid_content`. */
  content: z.optional(DocumentContent),
});
export type CreateDocumentBody = z.infer<typeof CreateDocumentBody>;

/** `PATCH /v1/documents/:id`. Moving it to a folder doesn't count as an edit. */
export const UpdateDocumentBody = z
  .object({ title: z.optional(Name), folderId: z.optional(z.nullable(z.uuid())) })
  .check(z.refine((body) => Object.keys(body).length > 0, 'Nothing to change'));
export type UpdateDocumentBody = z.infer<typeof UpdateDocumentBody>;

const Ids = z.array(z.uuid()).check(z.minLength(1), z.maxLength(100));

/** `POST /v1/documents/move`. Null moves them out of their folders. */
export const MoveDocumentsBody = z.object({ ids: Ids, folderId: z.nullable(z.uuid()) });
export type MoveDocumentsBody = z.infer<typeof MoveDocumentsBody>;

/**
 * `POST /v1/documents/trash` for the person's documents, and `/delete` for those in the
 * trash. `all` means every one of them.
 */
export const DocumentsBody = z.union([z.object({ ids: Ids }), z.object({ all: z.literal(true) })]);
export type DocumentsBody = z.infer<typeof DocumentsBody>;

/** The answer to these: the documents that were changed. The others were left out. */
export const ChangedDocuments = z.object({ ids: z.array(z.uuid()) });
export type ChangedDocuments = z.infer<typeof ChangedDocuments>;

/** `GET /v1/documents`, newest change first. */
export const ListDocumentsQuery = z.object({
  /** `true` lists the trash instead. */
  trashed: z.pipe(
    z._default(z.enum(['true', 'false']), 'false'),
    z.transform((value) => value === 'true'),
  ),
  /** Only what is in this folder, without the folders inside it. */
  folderId: z.optional(z.uuid()),
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(100)), 50),
  /** `nextCursor` of the page before. */
  cursor: z.optional(z.string().check(z.maxLength(200))),
});
export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuery>;

export const DocumentList = z.object({
  items: z.array(Document),
  /** Null on the last page. */
  nextCursor: z.nullable(z.string()),
});
export type DocumentList = z.infer<typeof DocumentList>;
