import type { Migration } from './index';

/** Adds bullet, numbered and task lists. Older documents are valid as they are. */
export const v4: Migration = { version: 4, migrate: (doc) => doc, migrateYDoc: null };
