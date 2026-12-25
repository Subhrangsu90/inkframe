import { createCollabService, type CollabService } from '../modules/collab/collab.service';
import type { DocumentsService } from '../modules/documents/documents.service';

/** For tests of the app that open no live connection. */
const createUnusedCollab = (documents: DocumentsService): CollabService =>
  createCollabService({
    documents,
    tokens: {
      issue: () => Promise.reject(new Error('not used in this test')),
      redeem: () => Promise.reject(new Error('not used in this test')),
    },
    repository: { load: () => Promise.reject(new Error('not used in this test')) },
  });

export { createUnusedCollab };
