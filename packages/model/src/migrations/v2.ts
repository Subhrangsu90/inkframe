import type { Migration } from './index';

/** Adds bold, italic, underline, strike and code. Older documents are valid as they are. */
export const v2: Migration = { version: 2, migrate: (doc) => doc, migrateYDoc: null };
