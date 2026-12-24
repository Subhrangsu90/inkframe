import {
  migrateDocument,
  MigrationError,
  SCHEMA_VERSION,
  validateDocument,
  type Migration,
  type MigrationErrorCode,
  type ValidationErrorCode,
} from '@inkframe-ui/model';
import { createYDoc, getBody } from '@inkframe-ui/model/ydoc';
import { yXmlFragmentToProsemirrorJSON } from 'y-prosemirror';
import { applyUpdate, encodeStateAsUpdate } from 'yjs';

interface MergedDocument {
  ok: true;
  /** One Yjs update that holds everything. */
  state: Uint8Array;
  /** In the newest schema version this code knows, also when `state` is older. */
  json: unknown;
  plainText: string;
}

/** What this code knows about document versions. Tests replace it. */
interface Schema {
  version: number;
  migrations?: readonly Migration[];
}

/** The result breaks the rules of the document schema. The code is safe to log. */
interface InvalidDocument {
  ok: false;
  reason: ValidationErrorCode | MigrationErrorCode;
}

/** Postgres can't store this character in text or JSON, and it means nothing in a document. */
const withoutNull = (_key: string, value: unknown): unknown =>
  typeof value === 'string' ? value.replaceAll('\0', '\uFFFD') : value;

/**
 * Merges Yjs updates into one, and checks that the result is a valid document.
 * Edits that build on one that hasn't arrived yet are kept in the state, and
 * appear once it does. `version` is the document's schema version.
 */
const mergeUpdates = (
  updates: Uint8Array[],
  version = SCHEMA_VERSION,
  schema: Schema = { version: SCHEMA_VERSION },
): MergedDocument | InvalidDocument => {
  const ydoc = createYDoc();
  try {
    ydoc.transact(() => {
      for (const update of updates) applyUpdate(ydoc, update);
    });

    let content: { content: unknown[] };
    try {
      content = yXmlFragmentToProsemirrorJSON(getBody(ydoc)) as typeof content;
    } catch (error) {
      // It calls itself for each level, so extreme nesting overflows the stack.
      return { ok: false, reason: error instanceof RangeError ? 'too_deep' : 'malformed' };
    }
    // Nobody has typed yet. The editor shows such a document as one empty paragraph.
    if (content.content.length === 0) content.content.push({ type: 'paragraph' });

    let current: unknown;
    try {
      current = migrateDocument(content, version, schema.migrations, schema.version);
    } catch (error) {
      // The document is newer than this code, for example during a deploy.
      if (error instanceof MigrationError) return { ok: false, reason: error.code };
      throw error;
    }
    const result = validateDocument(current);
    if (!result.ok) return { ok: false, reason: result.error.code };
    const { doc } = result;
    return {
      ok: true,
      state: encodeStateAsUpdate(ydoc),
      json: JSON.parse(JSON.stringify(doc.toJSON()), withoutNull),
      plainText: withoutNull('', doc.textBetween(0, doc.content.size, '\n')) as string,
    };
  } finally {
    ydoc.destroy();
  }
};

export { mergeUpdates };
export type { InvalidDocument, MergedDocument, Schema };
