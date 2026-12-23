import { Document, DocumentList, ErrorBody } from '@inkframe/contracts';
import { SCHEMA_VERSION } from '@inkframe-ui/model';
import { eq, inArray, sql } from 'drizzle-orm';
import express, { type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../common/config/db';
import { errorHandler } from '../../common/middleware/error.middleware';
import ApiError from '../../common/utils/api-error';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import createDocumentsRoutes from './documents.routes';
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

  let server: Server;
  let base: string;
  let alice: string;
  let bob: string;
  beforeAll(async () => {
    [alice, bob] = [await newPerson(), await newPerson()];
    const app = express();
    app.use(express.json());
    const service = createDocumentsService(connect(appUrl ?? ''));
    app.use('/v1/documents', createDocumentsRoutes(service, authenticate));
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/documents`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await tableOwner.delete(documents).where(inArray(documents.ownerId, people));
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
});
