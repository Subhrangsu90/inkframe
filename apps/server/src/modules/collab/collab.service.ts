import type { CollabRefusal, CollabToken } from '@inkframe/contracts';
import ApiError from '../../common/utils/api-error';
import { log } from '../../common/utils/logger';
import type { DocumentsService } from '../documents/documents.service';
import type { CollabTokens } from './collab.tokens';

/**
 * Ends one document's live connection. Hocuspocus sends `reason` to the browser.
 * The message is empty on purpose: Hocuspocus prints errors that have one.
 */
class RefusedError extends Error {
  override readonly name = 'RefusedError';
  readonly code = 4403;

  constructor(readonly reason: CollabRefusal) {
    super('');
  }
}

interface CollabServiceOptions {
  documents: Pick<DocumentsService, 'access'>;
  tokens: CollabTokens;
}

const createCollabService = ({ documents, tokens }: CollabServiceOptions) => ({
  issueToken: async (userId: string, id: string): Promise<CollabToken> => {
    const { documentId, canEdit } = await documents.access(userId, id);
    const token = await tokens.issue({ userId, documentId });
    return { token, documentId, readOnly: !canEdit };
  },

  /** Access is checked again, as it may have changed since the token was issued. */
  connect: async (
    token: string,
    documentId: string,
  ): Promise<{ userId: string; canEdit: boolean }> => {
    try {
      const grant = await tokens.redeem(token);
      if (grant?.documentId !== documentId) throw new RefusedError('invalid_token');
      const { canEdit } = await documents.access(grant.userId, documentId);
      return { userId: grant.userId, canEdit };
    } catch (error) {
      if (error instanceof RefusedError) throw error;
      if (error instanceof ApiError) throw new RefusedError('no_access');
      log.error('live connection could not be checked', { error });
      throw new RefusedError('unavailable');
    }
  },
});

type CollabService = ReturnType<typeof createCollabService>;

export { createCollabService, RefusedError };
export type { CollabService };
