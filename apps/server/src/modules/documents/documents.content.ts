import {
  migrateDocument,
  MigrationError,
  SCHEMA_VERSION,
  toImageId,
  validateDocument,
} from '@nib0-ui/model';
import { createYDoc, getBody } from '@nib0-ui/model/ydoc';
import type { DocumentContent } from '@nib0/contracts';
import { prosemirrorToYXmlFragment } from 'y-prosemirror';
import { encodeStateAsUpdate } from 'yjs';
import ApiError from '../../common/utils/api-error';

interface NewContent {
  /** The document's first edit, as a Yjs update. */
  update: Uint8Array;
  /** The images it shows. Whether the person may open them isn't checked here. */
  imageIds: string[];
}

const invalid = () =>
  new ApiError(400, 'invalid_content', 'This content is not a document nib0 can read.');

const upgrade = ({ body, schemaVersion }: DocumentContent): unknown => {
  try {
    return migrateDocument(body, schemaVersion);
  } catch (error) {
    // The tab is newer than this server, for example during a deploy.
    if (error instanceof MigrationError && error.code === 'newer_version') {
      throw ApiError.unavailable();
    }
    // Nothing has checked an older document yet, so a migration can fail on it.
    throw invalid();
  }
};

/** Upgrades and checks what a new document holds. Throws what the person is told. */
const readContent = (content: DocumentContent): NewContent => {
  const result = validateDocument(upgrade(content));
  if (!result.ok) throw invalid();

  const imageIds = new Set<string>();
  result.doc.descendants(({ type, attrs }) => {
    const id = type.name === 'image' ? toImageId(attrs['src']) : null;
    if (id) imageIds.add(id);
  });

  const ydoc = createYDoc();
  try {
    ydoc.transact(() => prosemirrorToYXmlFragment(result.doc, getBody(ydoc)));
    return { update: encodeStateAsUpdate(ydoc), imageIds: [...imageIds] };
  } finally {
    ydoc.destroy();
  }
};

/** At the current schema version. */
const currentContent = (body: DocumentContent['body']): DocumentContent => ({
  body,
  schemaVersion: SCHEMA_VERSION,
});

export { currentContent, readContent };
export type { NewContent };
