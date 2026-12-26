import { ChangedDocuments, Document, DocumentList, ErrorBody } from '@nib0/contracts';
import { SCHEMA_VERSION, toImageSource } from '@nib0-ui/model';
import { getBody } from '@nib0-ui/model/ydoc';
import { eq, inArray, sql } from 'drizzle-orm';
import express, { type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Doc, encodeStateAsUpdate, encodeStateVector, XmlElement, XmlText } from 'yjs';
import { createDb, type Db } from '../../common/config/db';
import { noRequestLimits } from '../../common/middleware/limit.middleware';
import { errorHandler } from '../../common/middleware/error.middleware';
import ApiError from '../../common/utils/api-error';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { createCollabRepository } from '../collab/collab.repository';
import { documentContent, documentUpdates } from '../collab/collab.tables';
import { documentImages, images } from '../images/images.tables';
import { createDocumentsRoutes, createNewDocumentRoutes } from './documents.routes';
import { createDocumentsService } from './documents.service';
import { documents } from './documents.tables';

const appUrl = serviceUrl('DATABASE_URL');
const systemUrl = serviceUrl('DATABASE_SYSTEM_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');

/** Stands in for `authenticate`, which has its own tests: the header is the user id. */
const authenticate: RequestHandler = (req, _res, next) => {
  const id = req.get('x-test-user');
  if (!id) throw ApiError.unauthorized();
  req.user = { id, name: 'Test', email: 'test@example.test' };
  next();
};

describe.runIf(appUrl && systemUrl && ownerUrl)('/v1/documents', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 5 });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');
  const people: string[] = [];
  const newPerson = async (): Promise<string> => {
    const id = randomUUID();
    people.push(id);
    await tableOwner.insert(user).values({ id, name: 'Test', email: `${id}@example.test` });
    return id;
  };

  const stored = createCollabRepository(connect(systemUrl ?? ''));
  let accessChanges: string[] = [];

  let server: Server;
  let base: string;
  let alice: string;
  let bob: string;
  beforeAll(async () => {
    [alice, bob] = [await newPerson(), await newPerson()];
    const app = express();
    const service = createDocumentsService(connect(appUrl ?? ''), {
      onAccessChange: (id) => void accessChanges.push(id),
      loadUpdates: stored.load,
    });
    app.use('/v1/documents', createNewDocumentRoutes(service, authenticate, noRequestLimits));
    app.use(express.json());
    app.use('/v1/documents', createDocumentsRoutes(service, authenticate, noRequestLimits));
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/documents`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await tableOwner.delete(documents).where(inArray(documents.ownerId, people));
    await tableOwner.delete(images).where(inArray(images.ownerId, people));
    await tableOwner.delete(user).where(inArray(user.id, people));
    await Promise.all(pools.map((pool) => pool.end()));
  });

  const send = async (
    person: string,
    method: string,
    path = '',
    body?: object,
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'x-test-user': person, 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as unknown };
  };
  const create = async (person: string, title = 'Draft') =>
    Document.parse((await send(person, 'POST', '', { title })).body);
  const list = async (person: string, query = '') =>
    DocumentList.parse((await send(person, 'GET', query)).body);
  const code = ({ status, body }: { status: number; body: unknown }) => [
    status,
    ErrorBody.parse(body).code,
  ];

  it('creates a document at the current schema version, untitled by default', async () => {
    const { status, body } = await send(alice, 'POST');
    expect(status).toBe(201);
    expect(Document.parse(body)).toMatchObject({
      title: '',
      schemaVersion: SCHEMA_VERSION,
      deletedAt: null,
    });
  });

  it('ignores fields a client may not set', async () => {
    const { body } = await send(alice, 'POST', '', { title: 'A', ownerId: bob, schemaVersion: 9 });
    const { id, schemaVersion } = Document.parse(body);
    expect(schemaVersion).toBe(SCHEMA_VERSION);
    const [row] = await tableOwner.select().from(documents).where(eq(documents.id, id));
    expect(row?.ownerId).toBe(alice);
  });

  it('a repeated create with the same key makes one document, also at the same time', async () => {
    const key = { 'idempotency-key': randomUUID() };
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => send(alice, 'POST', '', { title: 'Once' }, key)),
    );
    expect(results.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    expect(new Set(results.map(({ body }) => Document.parse(body).id)).size).toBe(1);

    // The key belongs to one person: for someone else it means nothing.
    const other = Document.parse((await send(bob, 'POST', '', {}, key)).body);
    expect(other.id).not.toBe(Document.parse(results[0]!.body).id);
    expect(code(await send(alice, 'POST', '', {}, { 'idempotency-key': 'a b' }))).toEqual([
      400,
      'bad_request',
    ]);
  });

  it('renames a document and moves it to the top of the list', async () => {
    const person = await newPerson();
    const first = await create(person, 'First');
    await create(person, 'Second');
    const renamed = await send(person, 'PATCH', `/${first.id}`, { title: '  Letter  ' });
    expect(Document.parse(renamed.body).title).toBe('Letter');
    expect((await list(person)).items.map((item) => item.title)).toEqual(['Letter', 'Second']);
  });

  it('moves to the trash and back, keeping the first trash date', async () => {
    const person = await newPerson();
    const { id, updatedAt } = await create(person);
    const trashed = Document.parse((await send(person, 'POST', `/${id}/trash`)).body);
    expect(trashed.deletedAt).not.toBeNull();
    const again = Document.parse((await send(person, 'POST', `/${id}/trash`)).body);
    expect(again.deletedAt).toBe(trashed.deletedAt);
    expect((await list(person)).items).toEqual([]);
    expect((await list(person, '?trashed=true')).items.map((item) => item.id)).toEqual([id]);

    const restored = Document.parse((await send(person, 'POST', `/${id}/restore`)).body);
    expect(restored).toMatchObject({ deletedAt: null, updatedAt });
    expect((await list(person)).items.map((item) => item.id)).toEqual([id]);
  });

  it('pages through every document once, even when many changed at the same moment', async () => {
    const person = await newPerson();
    const updatedAt = new Date();
    await tableOwner
      .insert(documents)
      .values(Array.from({ length: 7 }, () => ({ ownerId: person, schemaVersion: 1, updatedAt })));
    await tableOwner.insert(documents).values({ ownerId: person, schemaVersion: 1 });

    const seen: string[] = [];
    let query = '?limit=3';
    for (let page = 0; page < 5; page++) {
      const { items, nextCursor } = await list(person, query);
      seen.push(...items.map((item) => item.id));
      if (!nextCursor) break;
      query = `?limit=3&cursor=${nextCursor}`;
    }
    expect(seen).toHaveLength(8);
    expect(new Set(seen).size).toBe(8);
  });

  it('has no next page when the last one is exactly full', async () => {
    const person = await newPerson();
    await create(person);
    await create(person);
    expect((await list(person, '?limit=2')).nextCursor).toBeNull();
  });

  // Product plan, section 4.14: only opening by id says that a document exists.
  it("answers 403 no_access when opening someone else's document, and 404 for the rest", async () => {
    const { id } = await create(alice, 'Private');
    const opened = await send(bob, 'GET', `/${id}`);
    expect(code(opened)).toEqual([403, 'no_access']);
    expect(JSON.stringify(opened.body)).not.toContain('Private');

    expect(code(await send(bob, 'PATCH', `/${id}`, { title: 'Taken' }))).toEqual([
      404,
      'not_found',
    ]);
    expect(code(await send(bob, 'POST', `/${id}/trash`))).toEqual([404, 'not_found']);
    expect(code(await send(bob, 'POST', `/${id}/restore`))).toEqual([404, 'not_found']);
    expect((await list(bob)).items.map((item) => item.id)).not.toContain(id);
    expect(Document.parse((await send(alice, 'GET', `/${id}`)).body)).toMatchObject({
      title: 'Private',
      deletedAt: null,
    });
  });

  it.each([randomUUID(), 'not-an-id', '%00'])('answers 404 for the unknown id %s', async (id) => {
    expect(code(await send(alice, 'GET', `/${id}`))).toEqual([404, 'not_found']);
    expect(code(await send(alice, 'PATCH', `/${id}`, { title: 'A' }))).toEqual([404, 'not_found']);
  });

  it.each<[string, string, string, object?]>([
    ['a title that is not text', 'POST', '', { title: 1 }],
    ['a title that is too long', 'POST', '', { title: 'a'.repeat(256) }],
    ['a title with a null character', 'POST', '', { title: 'a\u0000b' }],
    ['a page size of zero', 'GET', '?limit=0'],
    ['a page size that is too large', 'GET', '?limit=101'],
    ['a broken cursor', 'GET', '?cursor=abc'],
    ['a cursor with other contents', 'GET', `?cursor=${btoa('["x","y"]')}`],
    ['an unknown trash filter', 'GET', '?trashed=maybe'],
  ])('refuses %s', async (_name, method, path, body) => {
    expect(code(await send(alice, method, path, body))).toEqual([400, 'bad_request']);
  });

  it('needs a title to rename, and says which field is wrong', async () => {
    const { id } = await create(alice);
    const { status, body } = await send(alice, 'PATCH', `/${id}`, {});
    expect(status).toBe(400);
    expect(ErrorBody.parse(body).details).toMatchObject([{ field: 'title' }]);
  });

  it('refuses every route without a session', async () => {
    const id = randomUUID();
    for (const [method, path] of [
      ['GET', ''],
      ['POST', ''],
      ['GET', `/${id}`],
      ['PATCH', `/${id}`],
      ['POST', `/${id}/trash`],
      ['POST', `/${id}/restore`],
    ] as const) {
      expect(code(await send('', method, path))).toEqual([401, 'unauthorized']);
    }
  });

  it('lets only inkframe_app ask whether a document exists', async () => {
    const error = await connect(systemUrl ?? '')
      .execute(sql`select document_exists(${randomUUID()}::uuid)`)
      .catch((e) => e);
    expect(error?.cause?.code).toBe('42501');
  });

  const text = (value: string) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: value }],
  });
  const contentOf = (...content: object[]) => ({
    schemaVersion: SCHEMA_VERSION,
    body: { type: 'doc', content },
  });
  /** What the merge job makes of the stored edits. */
  const readText = async (id: string) => {
    await stored.merge(id);
    const [row] = await tableOwner
      .select()
      .from(documentContent)
      .where(eq(documentContent.documentId, id));
    return row?.plainText;
  };
  const count = async (person: string) => {
    const rows = await tableOwner.select().from(documents).where(eq(documents.ownerId, person));
    return rows.length;
  };
  const addImage = async (person: string, documentId?: string) => {
    const id = randomUUID();
    await tableOwner.insert(images).values({ id, ownerId: person, storageKey: `images/${id}` });
    if (documentId) await tableOwner.insert(documentImages).values({ documentId, imageId: id });
    return id;
  };
  const imagesOf = async (documentId: string) => {
    const rows = await tableOwner
      .select()
      .from(documentImages)
      .where(eq(documentImages.documentId, documentId));
    return rows.map(({ imageId }) => imageId);
  };
  const imageBlock = (id: string) => ({ type: 'image', attrs: { src: toImageSource(id) } });

  describe('with content', () => {
    it('stores the content as the first edit, in the name of the person', async () => {
      const content = contentOf(text('Dear Asha'), text('Thank you'));
      const { status, body } = await send(alice, 'POST', '', { title: 'Letter', content });
      expect(status).toBe(201);
      const { id } = Document.parse(body);
      const edits = await tableOwner
        .select()
        .from(documentUpdates)
        .where(eq(documentUpdates.documentId, id));
      expect(edits.map(({ userId }) => userId)).toEqual([alice]);
      expect(await readText(id)).toBe('Dear Asha\nThank you');
    });

    it('takes more than an ordinary request, up to 5 MB', async () => {
      const large = Array.from({ length: 200 }, () => text('a'.repeat(10_000)));
      const { status } = await send(alice, 'POST', '', { content: contentOf(...large) });
      expect(status).toBe(201);
      const tooLarge = { content: contentOf(text('a'.repeat(5.1 * 1024 * 1024))) };
      expect(code(await send(alice, 'POST', '', tooLarge))).toEqual([413, 'bad_request']);
    });

    it('makes one document with one content when the request is repeated', async () => {
      const person = await newPerson();
      const key = { 'idempotency-key': randomUUID() };
      const body = { content: contentOf(text('Once')) };
      const results = await Promise.all([1, 2, 3].map(() => send(person, 'POST', '', body, key)));
      const ids = new Set(results.map((result) => Document.parse(result.body).id));
      expect(ids.size).toBe(1);
      expect(await readText([...ids][0]!)).toBe('Once');
    });

    it('creates nothing when the content is not a document', async () => {
      const person = await newPerson();
      const refused = [
        contentOf({ type: 'video' }),
        contentOf({ type: 'paragraph', attrs: { onclick: 'x' } }),
        contentOf({ type: 'image', attrs: { src: 'https://example.test/a.png' } }),
        contentOf(),
        { schemaVersion: SCHEMA_VERSION, body: {} },
      ];
      for (const content of refused) {
        expect(code(await send(person, 'POST', '', { content }))).toEqual([400, 'invalid_content']);
      }
      const newer = { ...contentOf(text('x')), schemaVersion: SCHEMA_VERSION + 1 };
      expect(code(await send(person, 'POST', '', { content: newer }))).toEqual([
        503,
        'unavailable',
      ]);
      expect(await count(person)).toBe(0);
    });

    it('shows only images the person could already open', async () => {
      const [own, foreign] = [await create(alice), await create(bob)];
      const mine = await addImage(alice, own.id);
      const theirs = await addImage(bob, foreign.id);
      const content = contentOf(imageBlock(mine), imageBlock(theirs), imageBlock(randomUUID()));
      const { body } = await send(alice, 'POST', '', { content });
      expect(await imagesOf(Document.parse(body).id)).toEqual([mine]);
    });
  });

  describe('duplicate', () => {
    const duplicate = async (person: string, id: string, headers = {}) =>
      send(person, 'POST', `/${id}/duplicate`, undefined, headers);

    it('copies the text and the images, and leaves the original alone', async () => {
      const original = await create(alice, 'Letter');
      const image = await addImage(alice, original.id);
      const { body } = await send(alice, 'POST', '', {
        title: 'Letter',
        content: contentOf(text('Dear Asha'), imageBlock(image)),
      });
      const first = Document.parse(body);
      const copy = Document.parse((await duplicate(alice, first.id)).body);
      expect(copy).toMatchObject({ title: 'Copy of Letter', deletedAt: null });
      expect(copy.id).not.toBe(first.id);
      expect(await imagesOf(copy.id)).toEqual([image]);

      // Also when the edits of the original are merged already.
      expect(await readText(first.id)).toContain('Dear Asha');
      const second = Document.parse((await duplicate(alice, first.id)).body);
      for (const { id } of [copy, second]) expect(await readText(id)).toContain('Dear Asha');
    });

    it('carries nothing of text that was deleted', async () => {
      const { id } = await create(alice);
      const ydoc = new Doc();
      const paragraph = new XmlElement('paragraph');
      const words = new XmlText('SECRET kept');
      paragraph.insert(0, [words]);
      getBody(ydoc).insert(0, [paragraph]);
      await stored.append(id, [{ userId: alice, update: encodeStateAsUpdate(ydoc) }]);
      const before = encodeStateVector(ydoc);
      words.delete(0, 7);
      await stored.append(id, [{ userId: alice, update: encodeStateAsUpdate(ydoc, before) }]);
      const copy = Document.parse((await duplicate(alice, id)).body);
      const bytes = Buffer.concat(await stored.load(copy.id)).toString('latin1');
      expect(bytes).toContain('kept');
      expect(bytes).not.toContain('SECRET');
    });

    it('copies an empty document, and keeps the name within its limit', async () => {
      const { id } = await create(alice, '');
      const copy = Document.parse((await duplicate(alice, id)).body);
      expect(copy.title).toBe('Copy of Untitled document');
      expect(await readText(copy.id)).toBe('');
      // The cut would fall in the middle of the emoji.
      const long = await create(alice, `${'a'.repeat(246)}😀`);
      const { title } = Document.parse((await duplicate(alice, long.id)).body);
      expect(title).toBe(`Copy of ${'a'.repeat(246)}`);
    });

    it('makes one copy when the request is repeated', async () => {
      const person = await newPerson();
      const { id } = await create(person);
      const key = { 'idempotency-key': randomUUID() };
      const answers = [await duplicate(person, id, key), await duplicate(person, id, key)];
      expect(new Set(answers.map(({ body }) => Document.parse(body).id)).size).toBe(1);
      expect(await count(person)).toBe(2);
    });

    it('answers 404 for a stranger, and for a document in the trash', async () => {
      const { id } = await create(alice);
      expect(code(await duplicate(bob, id))).toEqual([404, 'not_found']);
      expect(code(await duplicate(alice, 'nothing'))).toEqual([404, 'not_found']);
      await send(alice, 'POST', `/${id}/trash`);
      expect(code(await duplicate(alice, id))).toEqual([404, 'not_found']);
    });
  });

  describe('several documents', () => {
    const change = async (person: string, path: '/trash' | '/delete', body: object) =>
      ChangedDocuments.parse((await send(person, 'POST', path, body)).body).ids.sort();

    it('moves its own to the trash, leaving out those that are missing or not theirs', async () => {
      const [first, second, foreign] = [
        await create(alice),
        await create(alice),
        await create(bob),
      ];
      accessChanges = [];
      const ids = [first.id, second.id, foreign.id, randomUUID()];
      expect(await change(alice, '/trash', { ids })).toEqual([first.id, second.id].sort());
      expect(accessChanges.sort()).toEqual([first.id, second.id].sort());
      expect(await change(alice, '/trash', { ids })).toEqual([]);
      expect(Document.parse((await send(bob, 'GET', `/${foreign.id}`)).body).deletedAt).toBeNull();
    });

    it('deletes for good what is in the trash, with all that belongs to it', async () => {
      const { body } = await send(alice, 'POST', '', { content: contentOf(text('Gone')) });
      const { id } = Document.parse(body);
      await readText(id);
      await stored.append(id, [{ userId: alice, update: Uint8Array.of(0, 0) }]);
      const kept = await create(alice);
      const theirs = await create(bob);
      await send(bob, 'POST', `/${theirs.id}/trash`);
      expect(await change(alice, '/delete', { ids: [id, kept.id, theirs.id] })).toEqual([]);

      await send(alice, 'POST', `/${id}/trash`);
      accessChanges = [];
      expect(await change(alice, '/delete', { ids: [id, kept.id, theirs.id] })).toEqual([id]);
      expect(accessChanges).toEqual([id]);
      expect(code(await send(alice, 'GET', `/${id}`))).toEqual([404, 'not_found']);
      expect(await stored.load(id)).toEqual([]);
      expect(await stored.merge(id)).toEqual({ status: 'nothing_waits' });
      expect((await send(bob, 'GET', `/${theirs.id}`)).status).toBe(200);
    });

    it('takes all of them at once, and only those of that person', async () => {
      const person = await newPerson();
      const [first, second] = [await create(person), await create(person)];
      const foreign = await create(bob);
      const all = { all: true };
      expect(await change(person, '/delete', all)).toEqual([]);
      expect(await change(person, '/trash', all)).toEqual([first.id, second.id].sort());
      await send(person, 'POST', `/${second.id}/restore`);
      expect(await change(person, '/delete', all)).toEqual([first.id]);
      expect((await send(person, 'GET', `/${second.id}`)).status).toBe(200);
      expect((await send(bob, 'GET', `/${foreign.id}`)).status).toBe(200);
    });

    it('refuses a request that does not say which', async () => {
      const tooMany = { ids: Array.from({ length: 101 }, () => randomUUID()) };
      for (const body of [{}, { ids: [] }, { ids: ['x'] }, { all: false }, tooMany]) {
        expect(code(await send(alice, 'POST', '/delete', body))).toEqual([400, 'bad_request']);
      }
    });
  });
});
