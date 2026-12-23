import { SCHEMA_VERSION } from '../version';

/** Upgrades a document's JSON by one version. */
export interface Migration {
  /** The version this migration produces. It reads the version before it. */
  readonly version: number;
  /** Returns the upgraded document. It must not change its input. */
  readonly migrate: (doc: unknown) => unknown;
}

/**
 * Every migration, oldest first: `v2.ts`, `v3.ts` and so on, each with a
 * fixture. Empty while the schema is at version 1.
 */
export const migrations: readonly Migration[] = [];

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
 * Upgrades a document's JSON from `from` to `to`, one version at a time. The
 * result still has to pass `validateDocument`. A document newer than this code
 * is refused, because opening it could delete content this code doesn't know.
 */
export function migrateDocument(
  doc: unknown,
  from: number,
  steps: readonly Migration[] = migrations,
  to: number = SCHEMA_VERSION,
): unknown {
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

  let current = doc;
  for (let version = from + 1; version <= to; version++) {
    const step = steps.find((migration) => migration.version === version);
    if (!step) {
      throw new MigrationError(
        'missing_migration',
        `There is no migration to schema version ${version}.`,
      );
    }
    current = step.migrate(current);
  }
  return current;
}
