import type { Redis } from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

const Grant = z.object({
  userId: z.string(),
  documentId: z.uuid(),
  schemaVersion: z.number(),
});
/** Who may connect to which document, and the document schema their tab knows. */
type Grant = z.infer<typeof Grant>;

const LIFETIME_SECONDS = 60;

/** Only a hash is stored, so reading Valkey gives nobody a token that works. */
const keyOf = (token: string): string =>
  `collab-token:${createHash('sha256').update(token).digest('hex')}`;

/**
 * Single-use tokens for live connections (product plan, section 4.7). They are in
 * Valkey, so during a deploy the new server accepts a token from the old one.
 */
const createCollabTokens = (valkey: Redis) => ({
  issue: async (grant: Grant): Promise<string> => {
    const token = randomBytes(32).toString('base64url');
    await valkey.set(keyOf(token), JSON.stringify(grant), 'EX', LIFETIME_SECONDS);
    return token;
  },

  /** Reading and deleting is one step, so two connections can't share a token. */
  redeem: async (token: string): Promise<Grant | null> => {
    const stored = await valkey.getdel(keyOf(token));
    return stored === null ? null : Grant.parse(JSON.parse(stored));
  },
});

type CollabTokens = ReturnType<typeof createCollabTokens>;

export { createCollabTokens };
export type { CollabTokens };
