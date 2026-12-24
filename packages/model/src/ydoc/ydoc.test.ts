import { expect, test } from 'vitest';
import type { Migration } from '../migrations';
import { SCHEMA_VERSION } from '../version';
import { createYDoc, migrateYDoc } from './index';

const steps: Migration[] = [2, 3, 4].map((version) => ({
  version,
  migrate: (doc) => doc,
  // Version 3 only adds something, so documents stay as they are.
  migrateYDoc: version === 3 ? null : (ydoc) => ydoc.getArray('steps').push([version]),
}));

test('upgrades a live document in order, in one transaction', () => {
  const ydoc = createYDoc();
  let updates = 0;
  ydoc.on('update', () => updates++);
  migrateYDoc(ydoc, 1, 4, steps);
  expect(ydoc.getArray('steps').toArray()).toEqual([2, 4]);
  expect(updates).toBe(1);
});

test('changes nothing when a step is missing or the document is newer', () => {
  const ydoc = createYDoc();
  expect(() => migrateYDoc(ydoc, 1, 5, steps)).toThrow('no migration to schema version 5');
  expect(() => migrateYDoc(ydoc, SCHEMA_VERSION + 1, SCHEMA_VERSION)).toThrow('supports up to');
  expect(ydoc.getArray('steps').length).toBe(0);
});
