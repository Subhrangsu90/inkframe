import { SCHEMA_VERSION } from '@inkframe-ui/model';
import type { CollabRefusal, CollabToken, CreateCollabTokenBody } from '@inkframe/contracts';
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
  /** The newest document schema this server knows. */
  supported?: number;
}

interface Admission {
  userId: string;
  canEdit: boolean;
  /** The tab is newer than the document, which must be upgraded to this version first. */
  upgradeTo?: number;
}

const createCollabService = ({
  documents,
  tokens,
  supported = SCHEMA_VERSION,
}: CollabServiceOptions) => {
  /**
   * An older tab would delete blocks it doesn't know (product plan, section 4.3).
   * One newer than this server is told to wait until the server is updated too.
   */
  const checkVersion = (tab: number, document: number): void => {
    if (tab < document) {
      throw ApiError.conflict('Reload the page to open this document.', 'client_outdated');
    }
    if (tab > supported) throw ApiError.unavailable();
  };

  const issueToken = async (
    userId: string,
    id: string,
    { schemaVersion }: CreateCollabTokenBody,
  ): Promise<CollabToken> => {
    const access = await documents.access(userId, id);
    checkVersion(schemaVersion, access.schemaVersion);
    const { documentId, canEdit } = access;
    const token = await tokens.issue({ userId, documentId, schemaVersion });
    return { token, documentId, readOnly: !canEdit };
  };

  /** Everything is checked again, as it may have changed since the token was issued. */
  const connect = async (token: string, documentId: string): Promise<Admission> => {
    try {
      const grant = await tokens.redeem(token);
      if (grant?.documentId !== documentId) throw new RefusedError('invalid_token');
      const { userId, schemaVersion: tab } = grant;
      const { canEdit, schemaVersion } = await documents.access(userId, documentId);
      checkVersion(tab, schemaVersion);
      return { userId, canEdit, ...(tab > schemaVersion && { upgradeTo: tab }) };
    } catch (error) {
      if (error instanceof RefusedError) throw error;
      if (error instanceof ApiError) {
        if (error.code === 'client_outdated') throw new RefusedError('client_outdated');
        if (error.statusCode < 500) throw new RefusedError('no_access');
      }
      log.error('live connection could not be checked', { error });
      throw new RefusedError('unavailable');
    }
  };

  return { issueToken, connect };
};

type CollabService = ReturnType<typeof createCollabService>;

export { createCollabService, RefusedError };
export type { CollabService };
