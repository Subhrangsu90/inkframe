import type { Migration } from './index';

/** Adds code blocks and callouts. Older documents are valid as they are. */
export const v7: Migration = { version: 7, migrate: (doc) => doc, migrateYDoc: null };
