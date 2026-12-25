import { eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { connect as connectTcp, createServer, type AddressInfo, type Socket } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb, withUser, type Db } from '../../common/config/db';
import { output } from '../../common/utils/logger';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { documents } from '../documents/documents.tables';
import { createCollabRepository, DocumentGoneError } from './collab.repository';
import { documentUpdates } from './collab.tables';
import { createWriteQueue } from './collab.write-queue';

const appUrl = serviceUrl('DATABASE_URL');
const systemUrl = serviceUrl('DATABASE_SYSTEM_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');

/** Postgres behind a connection that can freeze: it stays open, but nothing passes. */
const createFreezableProxy = async (url: string) => {
  const { hostname, port } = new URL(url);
  const sockets = new Set<Socket>();
  let frozen = false;
  const server = createServer((client) => {
    const upstream = connectTcp(Number(port), hostname);
    for (const [from, to] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      sockets.add(from);
      from.on('data', (data) => {
        if (!frozen) to.write(data);
      });
      from.on('error', () => undefined);
      from.on('close', () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const proxied = new URL(url);
  proxied.hostname = '127.0.0.1';
  proxied.port = String((server.address() as AddressInfo).port);
  return {
    url: proxied.href,
    setFrozen: (value: boolean) => void (frozen = value),
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
};

describe.runIf(appUrl && systemUrl && ownerUrl)('storing edits in Postgres', () => {
  const pools: Pool[] = [];
  const connect = (url: string, timeoutMs?: number): Db => {
    const { db, pool } = createDb(url, { max: 2, timeoutMs });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');
  const system = connect(systemUrl ?? '');
  const alice = randomUUID();
  let documentId: string;

  const newDocument = async (): Promise<string> => {
    const [row] = await tableOwner
      .insert(documents)
      .values({ ownerId: alice, schemaVersion: 1 })
      .returning({ id: documents.id });
    return row!.id;
  };
  const stored = async (id: string) => {
    const rows = await tableOwner
      .select()
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, id))
      .orderBy(documentUpdates.seq);
    return rows.map(({ userId, update }) => [userId, ...update]);
  };

  beforeAll(async () => {
    await tableOwner
      .insert(user)
      .values({ id: alice, name: 'Test', email: `${alice}@example.test` });
    documentId = await newDocument();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await tableOwner.delete(documents).where(inArray(documents.ownerId, [alice]));
    await tableOwner.delete(user).where(eq(user.id, alice));
    await Promise.all(pools.map((pool) => pool.end()));
  });

  it('keeps every byte, the order, and who made each edit', async () => {
    const id = await newDocument();
    const { append } = createCollabRepository(system);
    // Bob has no account any more. That must not stop Alice's edits.
    await append(id, [
      { userId: alice, update: Uint8Array.of(0, 255, 10, 92) },
      { userId: 'bob', update: Uint8Array.of(39, 0) },
    ]);
    await append(id, [{ userId: alice, update: Uint8Array.of(7) }]);
    expect(await stored(id)).toEqual([
      [alice, 0, 255, 10, 92],
      ['bob', 39, 0],
      [alice, 7],
    ]);
  });

  it('notes when a document was last edited, but not for every key', async () => {
    const id = await newDocument();
    const { append } = createCollabRepository(system);
    const edit = { userId: alice, update: Uint8Array.of(1) };
    const setTime = (ago: string) =>
      tableOwner
        .update(documents)
        .set({ updatedAt: sql`now() - ${ago}::interval` })
        .where(eq(documents.id, id));
    const secondsAgo = async () => {
      const [row] = await tableOwner
        .select({ seconds: sql<number>`extract(epoch from now() - updated_at)::float` })
        .from(documents)
        .where(eq(documents.id, id));
      return row!.seconds;
    };

    await setTime('1 hour');
    await append(id, [edit]);
    expect(await secondsAgo()).toBeLessThan(4);

    await setTime('4 seconds');
    await append(id, [edit]);
    expect(await secondsAgo()).toBeGreaterThanOrEqual(4);
    expect(await stored(id)).toHaveLength(2);
  });

  it('has committed an edit by the time it counts as saved', async () => {
    const id = await newDocument();
    const queue = createWriteQueue({ store: createCollabRepository(system).append, intervalMs: 5 });
    await queue.add(id, { userId: alice, update: Uint8Array.of(1) });
    // Read on another connection, which sees only what is committed.
    expect(await stored(id)).toEqual([[alice, 1]]);
    await queue.close();
  });

  it('refuses edits of a document that was deleted while they waited', async () => {
    vi.spyOn(output, 'write').mockImplementation(() => undefined);
    const id = await newDocument();
    const queue = createWriteQueue({
      store: createCollabRepository(system).append,
      intervalMs: 50,
    });
    const saved = queue.add(id, { userId: alice, update: Uint8Array.of(1) });
    await tableOwner.delete(documents).where(eq(documents.id, id));
    await expect(saved).rejects.toBeInstanceOf(DocumentGoneError);
    await queue.close();
  });

  it('stores the edits after the database hung for a while', async () => {
    const lines: string[] = [];
    vi.spyOn(output, 'write').mockImplementation((line) => void lines.push(line));
    const id = await newDocument();
    const proxy = await createFreezableProxy(systemUrl!);
    try {
      const { append } = createCollabRepository(connect(proxy.url, 300));
      const queue = createWriteQueue({ store: append, intervalMs: 10, maxRetryMs: 100 });
      await queue.add(id, { userId: alice, update: Uint8Array.of(1) });

      proxy.setFrozen(true);
      let saved = false;
      const second = queue
        .add(id, { userId: alice, update: Uint8Array.of(2) })
        .then(() => (saved = true));
      await vi.waitFor(() => expect(lines.join('')).toContain('edits not stored'), 3_000);
      expect(saved).toBe(false);
      expect(await stored(id)).toEqual([[alice, 1]]);

      proxy.setFrozen(false);
      await second;
      // The attempt that hung may arrive after all, so the second edit can be there twice.
      const [first, ...rest] = await stored(id);
      expect(first).toEqual([alice, 1]);
      expect(rest.length).toBeGreaterThan(0);
      for (const row of rest) expect(row).toEqual([alice, 2]);
      await queue.close();
    } finally {
      await proxy.close();
    }
  }, 10_000);

  describe('access', () => {
    const denied = async (query: Promise<unknown>) => {
      const error = (await query.catch((e) => e)) as { cause?: { code?: string } } | undefined;
      // 42501 is insufficient_privilege.
      expect(error?.cause?.code).toBe('42501');
    };

    it('lets inkframe_system add, read and remove edits, but not change them', async () => {
      await denied(system.update(documentUpdates).set({ userId: 'x' }));
      await denied(system.execute(sql`truncate document_updates`));
    });

    it('gives inkframe_app nothing, not even for the owner of the document', async () => {
      const app = connect(appUrl!);
      await denied(withUser(app, alice, (tx) => tx.select().from(documentUpdates)));
      const row = { documentId, userId: alice, update: Uint8Array.of(1) };
      await denied(withUser(app, alice, (tx) => tx.insert(documentUpdates).values(row)));
    });
  });
});
