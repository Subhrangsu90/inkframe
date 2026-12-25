import type { Doc } from 'yjs';
import { SCHEMA_VERSION } from '../version';
import { v2 } from './v2';
import { v3 } from './v3';
import { v4 } from './v4';
import { v5 } from './v5';
import { v6 } from './v6';
import { v7 } from './v7';
import { v8 } from './v8';
import { v9 } from './v9';

/** Upgrades a document's JSON by one version. */
export interface Migration {
  /** The version this migration produces. It reads the version before it. */
  readonly version: number;
  /** Returns the upgraded document. It must not change its input. */
  readonly migrate: (doc: unknown) => unknown;
  /**
   * Makes the same change to a live document, in place. Null when a document of
   * the version before is already valid, as when a new kind of block is added.
   */
  readonly migrateYDoc: ((ydoc: Doc) => void) | null;
}

/**
 * Every migration, oldest first: `v2.ts`, `v3.ts` and so on, each with a
 * fixture.
 */
export const migrations: readonly Migration[] = [v2, v3, v4, v5, v6, v7, v8, v9];

export type MigrationErrorCode = 'invalid_version' | 'newer_version' | 'missing_migration';

export class MigrationError extends Error {
  override readonly name = 'MigrationError';

  constructor(
    readonly code: MigrationErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The migrations that lead from `from` to `to`, oldest first. Refuses a document
 * newer than `to`, because opening it could delete content this code doesn't know.
 */
export function migrationsBetween(
  from: number,
  to: number,
  steps: readonly Migration[] = migrations,
): Migration[] {
  if (!Number.isInteger(from) || from < 1) {
    throw new MigrationError(
      'invalid_version',
      'The schema version must be a whole number from 1.',
    );
  }
  if (from > to) {
    throw new MigrationError(
      'newer_version',
      `The document has schema version ${from}; this code supports up to ${to}.`,
    );
  }
  return Array.from({ length: to - from }, (_, index) => {
    const version = from + 1 + index;
    const step = steps.find((migration) => migration.version === version);
    if (!step) {
      throw new MigrationError(
        'missing_migration',
        `There is no migration to schema version ${version}.`,
      );
    }
    return step;
  });
}

/**
 * Upgrades a document's JSON from `from` to `to`, one version at a time. The
 * result still has to pass `validateDocument`.
 */
export function migrateDocument(
  doc: unknown,
  from: number,
  steps: readonly Migration[] = migrations,
  to: number = SCHEMA_VERSION,
): unknown {
  return migrationsBetween(from, to, steps).reduce((current, step) => step.migrate(current), doc);
}
