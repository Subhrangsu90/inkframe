// Its own entry point, @inkframe-ui/model/ydoc, so that only code that imports
// it pulls in Yjs (product plan, sections 4.2 and 8).
import { Doc, type XmlFragment } from 'yjs';
import { migrationsBetween, type Migration } from '../migrations';

export type YDoc = Doc;

/** Names of the parts of a Yjs document. They are stored, so never rename one. */
export const YDOC_PARTS = {
  /** The text and blocks, bound to ProseMirror. */
  body: 'body',
} as const;

/**
 * An empty document, held in memory only. It has no first paragraph: if each
 * client added one, two clients opening a new document would create two.
 */
export function createYDoc(): YDoc {
  return new Doc();
}

export function getBody(ydoc: YDoc): XmlFragment {
  return ydoc.getXmlFragment(YDOC_PARTS.body);
}

/**
 * Upgrades a live document in place, in one transaction. Do it on the server
 * only, once for each document: two copies upgraded apart would both keep their
 * changes when they merge.
 */
export function migrateYDoc(
  ydoc: YDoc,
  from: number,
  to: number,
  steps?: readonly Migration[],
): void {
  const needed = migrationsBetween(from, to, steps);
  ydoc.transact(() => {
    for (const step of needed) step.migrateYDoc?.(ydoc);
  });
}
