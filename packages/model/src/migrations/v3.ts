import type { Migration } from './index';

/** Adds headings, quotes, dividers and hard breaks. Older documents are valid as they are. */
export const v3: Migration = { version: 3, migrate: (doc) => doc, migrateYDoc: null };
