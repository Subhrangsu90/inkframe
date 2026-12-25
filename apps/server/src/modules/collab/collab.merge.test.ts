import { SCHEMA_VERSION } from '@nib0-ui/model';
import { eq, inArray, sql, type SQL } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { applyUpdate, Doc, encodeStateAsUpdate, XmlElement, XmlText } from 'yjs';
import { createDb, withUser, type Db } from '../../common/config/db';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { documents } from '../documents/documents.tables';
import { mergeUpdates } from './collab.merge';
import { createCollabRepository } from './collab.repository';
import { documentContent, documentStates, documentUpdates } from './collab.tables';

/** Someone typing: every change becomes one update, as in the browser. */
const createWriter = () => {
  const doc = new Doc();
  const updates: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => void updates.push(update));
  const body = doc.getXmlFragment('body');
  return {
    doc,
    updates,
    paragraph: (text: string) => {
      const node = new XmlElement('paragraph');
      node.insert(0, [new XmlText(text)]);
      body.push([node]);
    },
    /** Adds to the end of the last paragraph, so it builds on the edit before. */
    type: (text: string) => {
      const node = (body.get(body.length - 1) as XmlElement).get(0) as XmlText;
      node.insert(node.length, text);
    },
    element: (name: string) => body.push([new XmlElement(name)]),
    remove: (index: number) => body.delete(index),
  };
};

const textOf = (updates: Uint8Array[]): string => {
  const merged = mergeUpdates(updates);
  return merged.ok ? merged.plainText : `not valid: ${merged.reason}`;
};

describe('merging updates', () => {
  it('makes one state, the JSON copy and the plain text', () => {
    const writer = createWriter();
    writer.paragraph('One');
    writer.type(' more');
    writer.paragraph('Two');
    const merged = mergeUpdates(writer.updates);
    expect(merged).toMatchObject({
      ok: true,
      plainText: 'One more\nTwo',
      json: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'One more' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Two' }] },
        ],
      },
    });
    expect(merged.ok && textOf([merged.state])).toBe('One more\nTwo');
  });

  it('reads headings, quotes, dividers and line breaks', () => {
    const doc = new Doc();
    const block = (name: string, ...content: (XmlElement | XmlText)[]) => {
      const node = new XmlElement<{ level: number }>(name);
      node.insert(0, content);
      return node;
    };
    const heading = block('heading', new XmlText('Title'));
    heading.setAttribute('level', 2);
    const line = [new XmlText('one'), new XmlElement('hard_break'), new XmlText('two')];
    const quote = block('blockquote', block('paragraph', ...line) as XmlElement);
    doc
      .getXmlFragment('body')
      .insert(0, [heading as XmlElement, block('divider') as XmlElement, quote as XmlElement]);
    expect(mergeUpdates([encodeStateAsUpdate(doc)])).toMatchObject({
      ok: true,
      plainText: 'Title\none\ntwo',
      json: {
        content: [
          { type: 'heading', attrs: { level: 2 } },
          { type: 'divider' },
          { type: 'blockquote', content: [{ type: 'paragraph' }] },
        ],
      },
    });
  });

  it('gives the same result in any order, and when an update comes twice', () => {
    const writer = createWriter();
    writer.paragraph('a');
    for (const letter of 'bcdef') writer.type(letter);
    const { updates } = writer;
    expect(textOf(updates.toReversed())).toBe('abcdef');
    expect(textOf([...updates, ...updates])).toBe('abcdef');
  });

  it('takes a document nobody has typed in as one empty paragraph', () => {
    const writer = createWriter();
    writer.paragraph('gone');
    writer.remove(0);
    const empty = { ok: true, json: { type: 'doc', content: [{ type: 'paragraph' }] } };
    expect(mergeUpdates(writer.updates)).toMatchObject(empty);
    expect(mergeUpdates([])).toMatchObject(empty);
  });

  it('refuses what the schema does not know, and nesting that would overflow the stack', () => {
    const writer = createWriter();
    writer.element('script');
    expect(mergeUpdates(writer.updates)).toEqual({ ok: false, reason: 'unknown_type' });

    const doc = new Doc();
    doc.transact(() => {
      let parent = new XmlElement('paragraph');
      doc.getXmlFragment('body').push([parent]);
      for (let i = 0; i < 20_000; i++) {
        const child = new XmlElement('paragraph');
        parent.push([child]);
        parent = child;
      }
    });
    expect(mergeUpdates([encodeStateAsUpdate(doc)])).toEqual({ ok: false, reason: 'too_deep' });
  });
});

const appUrl = serviceUrl('DATABASE_URL');
const systemUrl = serviceUrl('DATABASE_SYSTEM_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');

describe.runIf(appUrl && systemUrl && ownerUrl)('merging in Postgres', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 6 });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');
  const system = connect(systemUrl ?? '');
  const repository = createCollabRepository(system);
  const alice = randomUUID();

  const newDocument = async (): Promise<string> => {
    const [row] = await tableOwner
      .insert(documents)
      .values({ ownerId: alice, schemaVersion: SCHEMA_VERSION })
      .returning({ id: documents.id });
    return row!.id;
  };
  const append = (id: string, updates: Uint8Array[]) =>
    repository.append(
      id,
      updates.map((update) => ({ userId: alice, update })),
    );
  const waiting = (id: string) =>
    tableOwner.$count(documentUpdates, eq(documentUpdates.documentId, id));
  const content = async (id: string) =>
    (await tableOwner.select().from(documentContent).where(eq(documentContent.documentId, id)))[0];
  const loaded = async (id: string) => textOf(await repository.load(id));

  /** A transaction of its own, to hold a lock or an edit that is not committed yet. */
  const session = async () => {
    const client = await pools[0]!.connect();
    await client.query('begin');
    const { rows } = await client.query<{ pid: number }>('select pg_backend_pid() as pid');
    return {
      query: client.query.bind(client) as typeof client.query,
      /** Waits until something waits for this transaction. */
      isBlocking: () =>
        vi.waitFor(async () => {
          const waiters = await tableOwner.execute(
            sql`select 1 from pg_stat_activity where ${rows[0]!.pid} = any(pg_blocking_pids(pid))`,
          );
          expect(waiters.rowCount).toBe(1);
        }, 3_000),
      [Symbol.asyncDispose]: async () => {
        await client.query('rollback');
        client.release();
      },
    };
  };

  beforeAll(async () => {
    await tableOwner
      .insert(user)
      .values({ id: alice, name: 'Test', email: `${alice}@example.test` });
  });
  afterAll(async () => {
    await tableOwner.delete(documents).where(inArray(documents.ownerId, [alice]));
    await tableOwner.delete(user).where(eq(user.id, alice));
    await Promise.all(pools.map((pool) => pool.end()));
  });

  it('moves the edits into one state, again and again', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('Hello');
    await append(id, writer.updates.splice(0));
    expect(await repository.merge(id)).toEqual({ status: 'merged' });
    expect([await waiting(id), await loaded(id)]).toEqual([0, 'Hello']);

    writer.type(' world');
    await append(id, writer.updates.splice(0));
    expect(await loaded(id)).toBe('Hello world');
    expect((await content(id))?.plainText).toBe('Hello');
    await repository.merge(id);
    expect((await content(id))?.plainText).toBe('Hello world');
    expect(await repository.load(id)).toHaveLength(1);
    expect(await repository.merge(id)).toEqual({ status: 'nothing_waits' });
  });

  // Phase 0 gate. `seq` is given out before the commit, so a lower one can appear late.
  it('loses nothing when an edit with a lower seq is committed during the merge', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('zero');
    await append(id, writer.updates.splice(0));
    await repository.merge(id);
    writer.type(' first');
    writer.type(' second');
    const [first, second] = writer.updates as [Uint8Array, Uint8Array];

    await using late = await session();
    await using blocker = await session();
    const { rows } = await late.query<{ seq: string }>(
      'insert into document_updates (document_id, user_id, update) values ($1, $2, $3) returning seq',
      [id, alice, Buffer.from(first)],
    );
    await append(id, [second]);
    const [row] = await tableOwner
      .select({ seq: documentUpdates.seq })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, id));
    expect(Number(rows[0]!.seq)).toBeLessThan(row!.seq);

    // Stops the merge after it has read `second`, and before it deletes anything.
    await blocker.query('select 1 from document_states where document_id = $1 for update', [id]);
    const merge = repository.merge(id);
    await blocker.isBlocking();
    await late.query('commit');
    await blocker.query('commit');
    expect(await merge).toEqual({ status: 'merged' });

    expect(await waiting(id)).toBe(1);
    expect(await loaded(id)).toBe('zero first second');
    await repository.merge(id);
    expect([await waiting(id), await loaded(id)]).toEqual([0, 'zero first second']);
  });

  it('never hides an edit from someone who opens the document during a merge', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('Hello');
    await append(id, writer.updates);
    // A merge finishes right after each statement that loading sends.
    const db = {
      execute: async (query: SQL) => {
        const result = await system.execute(query);
        await repository.merge(id);
        return result;
      },
    } as unknown as Db;
    expect(textOf(await createCollabRepository(db).load(id))).toBe('Hello');
    expect(await waiting(id)).toBe(0);
    expect(textOf(await createCollabRepository(db).load(id))).toBe('Hello');
  });

  it('merges a document only once at a time, and reads its edits only when it is its turn', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('One');
    await append(id, writer.updates.splice(0));
    await using other = await session();
    await other.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
    const merge = repository.merge(id);
    await other.isBlocking();
    writer.type(' two');
    await append(id, writer.updates);
    await other.query('commit');
    expect(await merge).toEqual({ status: 'merged' });
    expect([await waiting(id), await loaded(id)]).toEqual([0, 'One two']);
  });

  it('holds back an invalid document, keeps its edits, and goes on once it is valid', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('Good');
    await append(id, writer.updates.splice(0));
    await repository.merge(id);

    writer.element('script');
    writer.paragraph('More');
    await append(id, writer.updates.splice(0));
    const held = { status: 'held', reason: 'unknown_type' };
    expect(await repository.merge(id)).toEqual({ ...held, isNew: true });
    expect(await repository.merge(id)).toEqual({ ...held, isNew: false });
    expect(await waiting(id)).toBe(2);
    expect((await content(id))?.plainText).toBe('Good');
    const [good] = await tableOwner
      .select()
      .from(documentStates)
      .where(eq(documentStates.documentId, id));
    expect(textOf([good!.state])).toBe('Good');

    writer.remove(1);
    await append(id, writer.updates.splice(0));
    expect(await repository.merge(id)).toEqual({ status: 'merged' });
    expect([await waiting(id), await loaded(id)]).toEqual([0, 'Good\nMore']);
  });

  it('holds back a document whose very first edits are invalid', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.element('script');
    await append(id, writer.updates.splice(0));
    expect(await repository.merge(id)).toMatchObject({ status: 'held' });
    writer.remove(0);
    writer.paragraph('Fine');
    await append(id, writer.updates);
    await repository.merge(id);
    expect(await loaded(id)).toBe('Fine');
  });

  it('is not stopped by a character Postgres cannot store', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('a\0b');
    await append(id, writer.updates);
    expect(await repository.merge(id)).toEqual({ status: 'merged' });
    expect((await content(id))?.plainText).toBe('a\uFFFDb');
    // The document itself is untouched.
    const doc = new Doc();
    for (const update of await repository.load(id)) applyUpdate(doc, update);
    expect(doc.getXmlFragment('body').toString()).toContain('a\0b');
  });

  it('writes the JSON copy in the newest version, and waits with a document newer than itself', async () => {
    const id = await newDocument();
    const writer = createWriter();
    writer.paragraph('Text');
    await append(id, writer.updates);
    const migrate = vi.fn(() => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Upgraded' }] }],
    }));
    const migrations = [{ version: SCHEMA_VERSION + 1, migrate, migrateYDoc: null }];
    const newer = createCollabRepository(system, { version: SCHEMA_VERSION + 1, migrations });

    await tableOwner
      .update(documents)
      .set({ schemaVersion: SCHEMA_VERSION + 1 })
      .where(eq(documents.id, id));
    const newerThanCode = { status: 'held', reason: 'newer_version' };
    expect(await repository.merge(id)).toMatchObject(newerThanCode);
    expect(await waiting(id)).toBe(1);

    await tableOwner
      .update(documents)
      .set({ schemaVersion: SCHEMA_VERSION })
      .where(eq(documents.id, id));
    expect(await newer.merge(id)).toEqual({ status: 'merged' });
    expect((await content(id))?.plainText).toBe('Upgraded');
    expect(await loaded(id)).toBe('Text');
  });

  it('has nothing to do for a document that is gone', async () => {
    expect(await repository.merge(randomUUID())).toEqual({ status: 'nothing_waits' });
  });

  it('finds documents whose edits have waited for more than a minute', async () => {
    const [fresh, old, held] = [await newDocument(), await newDocument(), await newDocument()];
    const writer = createWriter();
    writer.element('script');
    for (const id of [fresh, old, held]) await append(id, writer.updates);
    await repository.merge(held);
    await tableOwner
      .update(documentUpdates)
      .set({ createdAt: sql`now() - interval '2 minutes'` })
      .where(inArray(documentUpdates.documentId, [old, held]));
    const found = async () =>
      (await repository.findUnmerged()).filter((id) => [fresh, old, held].includes(id));
    expect(await found()).toEqual([old]);

    await tableOwner
      .update(documentStates)
      .set({ heldAt: sql`now() - interval '2 hours'` })
      .where(eq(documentStates.documentId, held));
    expect((await found()).toSorted()).toEqual([old, held].toSorted());
  });

  it('gives inkframe_app nothing, and lets inkframe_system delete no state', async () => {
    const denied = async (query: Promise<unknown>) => {
      const error = (await query.catch((e) => e)) as { cause?: { code?: string } } | undefined;
      expect(error?.cause?.code).toBe('42501');
    };
    const app = connect(appUrl!);
    for (const table of [documentStates, documentContent]) {
      await denied(withUser(app, alice, (tx) => tx.select().from(table)));
      await denied(system.delete(table));
    }
  });
});
