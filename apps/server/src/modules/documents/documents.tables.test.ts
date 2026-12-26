import { eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, withUser, type Db } from '../../common/config/db';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { documentUpdates } from '../collab/collab.tables';
import { documents } from './documents.tables';

const appUrl = serviceUrl('DATABASE_URL');
const systemUrl = serviceUrl('DATABASE_SYSTEM_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');

/** Postgres error codes. Drizzle keeps the original error as the cause. */
const NO_PRIVILEGE_OR_POLICY = '42501';
const CHECK_FAILED = '23514';
const errorCode = async (query: Promise<unknown>): Promise<string | undefined> => {
  try {
    await query;
    return undefined;
  } catch (error) {
    return ((error as Error).cause as { code?: string } | undefined)?.code;
  }
};

describe.runIf(appUrl && systemUrl && ownerUrl)('documents table access', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 2 });
    pools.push(pool);
    return db;
  };
  const app = connect(appUrl ?? '');
  const system = connect(systemUrl ?? '');
  const tableOwner = connect(ownerUrl ?? '');

  const alice = randomUUID();
  const bob = randomUUID();

  const create = async (ownerId: string, title: string): Promise<string> => {
    const [row] = await withUser(app, ownerId, (tx) =>
      tx.insert(documents).values({ ownerId, title, schemaVersion: 1 }).returning(),
    );
    return row!.id;
  };
  /** Reads past row-level security, to see what is really stored. */
  const stored = async (id: string) =>
    (await tableOwner.select().from(documents).where(eq(documents.id, id)))[0];

  beforeAll(async () => {
    await tableOwner
      .insert(user)
      .values([alice, bob].map((id) => ({ id, name: 'Test', email: `${id}@example.test` })));
  });
  afterAll(async () => {
    await tableOwner.delete(documents).where(inArray(documents.ownerId, [alice, bob]));
    await tableOwner.delete(user).where(inArray(user.id, [alice, bob]));
    await Promise.all(pools.map((pool) => pool.end()));
  });

  it('lets a person create, read, rename and trash their own document', async () => {
    const id = await create(alice, 'Draft');
    await withUser(app, alice, (tx) =>
      tx
        .update(documents)
        .set({ title: 'Letter', deletedAt: new Date() })
        .where(eq(documents.id, id)),
    );
    const rows = await withUser(app, alice, (tx) =>
      tx.select().from(documents).where(eq(documents.id, id)),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ownerId: alice, title: 'Letter', schemaVersion: 1 });
    expect(rows[0]?.deletedAt).toBeInstanceOf(Date);
  });

  it("hides one person's documents from another", async () => {
    const id = await create(alice, 'Private');
    const own = await create(bob, "Bob's");
    expect(
      await withUser(app, bob, (tx) => tx.select().from(documents).where(eq(documents.id, id))),
    ).toEqual([]);
    const all = await withUser(app, bob, (tx) => tx.select().from(documents));
    expect(all.map((row) => row.id)).toEqual([own]);
  });

  it("changes nothing when a person updates someone else's document", async () => {
    const id = await create(alice, 'Private');
    const changed = await withUser(app, bob, (tx) =>
      tx.update(documents).set({ title: 'Taken' }).where(eq(documents.id, id)).returning(),
    );
    expect(changed).toEqual([]);
    expect((await stored(id))?.title).toBe('Private');
  });

  it('refuses a document created in the name of someone else', async () => {
    const query = withUser(app, bob, (tx) =>
      tx.insert(documents).values({ ownerId: alice, schemaVersion: 1 }),
    );
    expect(await errorCode(query)).toBe(NO_PRIVILEGE_OR_POLICY);
  });

  it('refuses to change the owner, even for the owner', async () => {
    const id = await create(alice, 'Mine');
    const giveAway = withUser(app, alice, (tx) =>
      tx.update(documents).set({ ownerId: bob }).where(eq(documents.id, id)),
    );
    expect(await errorCode(giveAway)).toBe(NO_PRIVILEGE_OR_POLICY);
    expect((await stored(id))?.ownerId).toBe(alice);
  });

  it('deletes only from the trash, and only for the owner', async () => {
    const id = await create(alice, 'Mine');
    const remove = (person: string) =>
      withUser(app, person, (tx) => tx.delete(documents).where(eq(documents.id, id)).returning());
    expect(await remove(alice)).toEqual([]);
    await withUser(app, alice, (tx) =>
      tx.update(documents).set({ deletedAt: new Date() }).where(eq(documents.id, id)),
    );
    expect(await remove(bob)).toEqual([]);
    expect(await remove('')).toEqual([]);
    expect(await stored(id)).toBeDefined();
    expect(await remove(alice)).toHaveLength(1);
    expect(await stored(id)).toBeUndefined();
  });

  it('lets a person add an edit to their own document, in their own name, and read none', async () => {
    const documentId = await create(alice, 'Mine');
    const add = (person: string, userId: string) =>
      withUser(app, person, (tx) =>
        tx.insert(documentUpdates).values({ documentId, userId, update: Uint8Array.of(0, 0) }),
      );
    expect(await errorCode(add(alice, alice))).toBeUndefined();
    expect(await errorCode(add(alice, bob))).toBe(NO_PRIVILEGE_OR_POLICY);
    expect(await errorCode(add(bob, bob))).toBe(NO_PRIVILEGE_OR_POLICY);
    const read = withUser(app, alice, (tx) => tx.select().from(documentUpdates));
    expect(await errorCode(read)).toBe(NO_PRIVILEGE_OR_POLICY);
  });

  it('shows and accepts nothing when no person is set', async () => {
    await create(alice, 'Private');
    expect(await app.select().from(documents)).toEqual([]);
    expect(await withUser(app, '', (tx) => tx.select().from(documents))).toEqual([]);
    const query = withUser(app, '', (tx) =>
      tx.insert(documents).values({ ownerId: '', schemaVersion: 1 }),
    );
    expect(await errorCode(query)).toBe(NO_PRIVILEGE_OR_POLICY);
  });

  it('gives inkframe_system the schema version and edit time, and nothing a person wrote or owns', async () => {
    await system.select({ version: documents.schemaVersion }).from(documents).limit(1);
    const queries = [
      system.select({ title: documents.title }).from(documents),
      system.select({ owner: documents.ownerId }).from(documents),
      system.update(documents).set({ title: 'x' }),
      system.delete(documents),
    ];
    for (const query of queries) expect(await errorCode(query)).toBe(NO_PRIVILEGE_OR_POLICY);
  });

  it('refuses a schema version below 1', async () => {
    const query = withUser(app, alice, (tx) =>
      tx.insert(documents).values({ ownerId: alice, schemaVersion: 0 }),
    );
    expect(await errorCode(query)).toBe(CHECK_FAILED);
  });
});

// Protects tables added later: a migration that forgets row-level security, or
// that makes a running role the owner, fails here.
describe.runIf(ownerUrl)('every table', () => {
  const { db, pool } = createDb(ownerUrl ?? '', { max: 1 });
  afterAll(() => pool.end());

  it('has row-level security and belongs to inkframe_owner', async () => {
    const { rows } = await db.execute<{ name: string; rls: boolean; owner: string }>(sql`
      select relname as name, relrowsecurity as rls, pg_get_userbyid(relowner) as owner
      from pg_class
      where relkind in ('r', 'p') and relnamespace = 'public'::regnamespace`);
    expect(rows.map((row) => row.name)).toContain('documents');
    expect(rows.filter((row) => !row.rls || row.owner !== 'inkframe_owner')).toEqual([]);
  });
});
