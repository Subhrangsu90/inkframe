import type { Migration } from './index';

/** Adds tables. Older documents are valid as they are. */
export const v8: Migration = { version: 8, migrate: (doc) => doc, migrateYDoc: null };
