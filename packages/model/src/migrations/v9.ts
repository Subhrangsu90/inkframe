import type { Migration } from './index';

/** Adds images. Older documents are valid as they are. */
export const v9: Migration = { version: 9, migrate: (doc) => doc, migrateYDoc: null };
