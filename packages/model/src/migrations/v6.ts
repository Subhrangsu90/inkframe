import type { Migration } from './index';

/** Adds alignment, indent and line spacing to paragraphs and headings. Older documents are valid as they are. */
export const v6: Migration = { version: 6, migrate: (doc) => doc, migrateYDoc: null };
