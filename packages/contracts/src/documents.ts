import * as z from 'zod/mini';

/** One line of text. Control characters are refused; Postgres can't store all of them. */
const Title = z
  .string()
  .check(z.trim(), z.maxLength(255), z.regex(/^\P{Cc}*$/u, 'Must not contain control characters'));

/** A document without its text. Dates are ISO strings in UTC. */
export const Document = z.object({
  id: z.uuid(),
  /** Empty for an untitled document. */
  title: z.string(),
  schemaVersion: z.int().check(z.positive()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** When it was moved to the trash, or null. */
  deletedAt: z.nullable(z.iso.datetime()),
});
export type Document = z.infer<typeof Document>;

/** `POST /v1/documents`, with an optional `Idempotency-Key` header. */
export const CreateDocumentBody = z.object({ title: z._default(Title, '') });
export type CreateDocumentBody = z.infer<typeof CreateDocumentBody>;

/** `PATCH /v1/documents/:id` */
export const UpdateDocumentBody = z.object({ title: Title });
export type UpdateDocumentBody = z.infer<typeof UpdateDocumentBody>;

/** `GET /v1/documents`, newest change first. */
export const ListDocumentsQuery = z.object({
  /** `true` lists the trash instead. */
  trashed: z.pipe(
    z._default(z.enum(['true', 'false']), 'false'),
    z.transform((value) => value === 'true'),
  ),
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
