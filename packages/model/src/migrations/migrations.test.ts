import { describe, expect, test } from 'vitest';
import { validateDocument } from '../validate';
import { SCHEMA_VERSION } from '../version';
import { migrateDocument, MigrationError, migrations, type Migration } from './index';

const versions = Array.from({ length: SCHEMA_VERSION }, (_, index) => index + 1);

async function loadFixture(version: number): Promise<unknown> {
  const file: { default: unknown } = await import(`./fixtures/v${version}.json`);
  return file.default;
}

function errorCode(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof MigrationError) return error.code;
    throw error;
  }
  return undefined;
}

// These fail when SCHEMA_VERSION is raised without a migration and a fixture.
describe('released versions', () => {
  test('there is one migration for each version after the first, in order', () => {
    expect(migrations.map((migration) => migration.version)).toEqual(versions.slice(1));
  });

  test.each(versions)('the version %i fixture upgrades to a valid document', async (version) => {
    const fixture = await loadFixture(version);
    const result = validateDocument(migrateDocument(fixture, version));
    expect(result.ok).toBe(true);
  });

  test('a current document is returned unchanged', async () => {
    const fixture = await loadFixture(SCHEMA_VERSION);
    expect(migrateDocument(fixture, SCHEMA_VERSION)).toBe(fixture);
  });
});

describe('migrateDocument', () => {
  const addStep = (version: number): Migration => ({
    version,
    migrate: (doc) => [...(doc as number[]), version],
    migrateYDoc: null,
  });
  const steps = [addStep(2), addStep(3), addStep(4)];

  test('runs only the steps the document needs, in order', () => {
    expect(migrateDocument([], 1, steps, 4)).toEqual([2, 3, 4]);
    expect(migrateDocument([], 3, steps, 4)).toEqual([4]);
    expect(migrateDocument([], 1, steps.toReversed(), 4)).toEqual([2, 3, 4]);
  });

  test('refuses a document newer than this code', () => {
    expect(errorCode(() => migrateDocument([], SCHEMA_VERSION + 1))).toBe('newer_version');
  });

  test('refuses to skip a missing step', () => {
    expect(errorCode(() => migrateDocument([], 1, [addStep(3)], 3))).toBe('missing_migration');
  });

  test.each([0, -1, 1.5, Number.NaN])('refuses version %s', (version) => {
    expect(errorCode(() => migrateDocument([], version))).toBe('invalid_version');
  });
});
