import type { Migration } from './index';

/** Adds links, colors, fonts, sizes, and small, lowered and raised text. Older documents are valid as they are. */
export const v5: Migration = { version: 5, migrate: (doc) => doc, migrateYDoc: null };
