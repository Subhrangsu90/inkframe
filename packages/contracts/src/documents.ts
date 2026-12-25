import * as z from 'zod';

/** One line of text. Control characters are refused; Postgres can't store all of them. */
const Title = z
  .string()
  .trim()
  .max(255)
  .regex(/^\P{Cc}*$/u, 'Must not contain control characters');

/** A document without its text. Dates are ISO strings in UTC. */
export const Document = z.object({
  id: z.uuid(),
  /** Empty for an untitled document. */
  title: z.string(),
  schemaVersion: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** When it was moved to the trash, or null. */
  deletedAt: z.iso.datetime().nullable(),
});
export type Document = z.infer<typeof Document>;

/** `POST /v1/documents`, with an optional `Idempotency-Key` header. */
export const CreateDocumentBody = z.object({ title: Title.default('') });
export type CreateDocumentBody = z.infer<typeof CreateDocumentBody>;

/** `PATCH /v1/documents/:id` */
export const UpdateDocumentBody = z.object({ title: Title });
export type UpdateDocumentBody = z.infer<typeof UpdateDocumentBody>;

/** `GET /v1/documents`, newest change first. */
export const ListDocumentsQuery = z.object({
  /** `true` lists the trash instead. */
  trashed: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** `nextCursor` of the page before. */
  cursor: z.string().max(200).optional(),
});
export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuery>;

export const DocumentList = z.object({
  items: z.array(Document),
  /** Null on the last page. */
  nextCursor: z.string().nullable(),
});
export type DocumentList = z.infer<typeof DocumentList>;
