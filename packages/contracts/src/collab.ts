import { z } from 'zod';

/** `POST /v1/documents/:id/collab-token`. Works once, for about a minute. */
export const CollabToken = z.object({
  token: z.string(),
  /** The document's id as the server writes it. Connect with this one. */
  documentId: z.uuid(),
  /** The server drops edits sent over this connection. */
  readOnly: z.boolean(),
});
export type CollabToken = z.infer<typeof CollabToken>;

/**
 * Sent by the browser after its edits, as a stateless message. The answer comes
 * once everything sent before it is in the database.
 */
export const CollabClientMessage = z.object({
  type: z.literal('save'),
  id: z.number().int().nonnegative(),
});
export type CollabClientMessage = z.infer<typeof CollabClientMessage>;

/** Sent by the server, as a stateless message. */
export const CollabServerMessage = z.discriminatedUnion('type', [
  /**
   * The only sign that edits are saved. The sync status of the protocol itself
   * says only that the server has them in memory.
   */
  z.object({ type: z.literal('saved'), id: z.number().int().nonnegative() }),
  /** The database is behind, so the editor must be read-only until `paused` is false. */
  z.object({ type: z.literal('paused'), paused: z.boolean() }),
]);
export type CollabServerMessage = z.infer<typeof CollabServerMessage>;

/** Why the server refused a connection to a document. */
export const CollabRefusal = z.enum([
  /** Used, expired or for another document. Ask for a new one. */
  'invalid_token',
  'no_access',
  /** Something failed on the server. Try again later. */
  'unavailable',
  /** The edit would make the document too large. */
  'too_large',
]);
export type CollabRefusal = z.infer<typeof CollabRefusal>;
