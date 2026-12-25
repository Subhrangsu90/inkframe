import { ErrorBody, Image, ImageUpload, MAX_IMAGE_BYTES } from '@nib0/contracts';
import { eq, inArray, sql } from 'drizzle-orm';
import express, { type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, withUser, type Db } from '../../common/config/db';
import type { Storage } from '../../common/config/storage';
import { errorHandler } from '../../common/middleware/error.middleware';
import ApiError from '../../common/utils/api-error';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { createDocumentsService } from '../documents/documents.service';
import { documents } from '../documents/documents.tables';
import { findImageType } from './images.file-type';
import { createDocumentImagesRoutes, createImagesRoutes } from './images.routes';
import { createImagesService } from './images.service';
import { images } from './images.tables';

const appUrl = serviceUrl('DATABASE_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');

const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));
const PNG = bytes('\x89PNG\r\n\x1a\n and the rest of it');
const HTML = bytes('<!doctype html><script>alert(1)</script>');

describe('findImageType', () => {
  it('knows images by their first bytes', () => {
    expect(findImageType(PNG)).toBe('image/png');
    expect(findImageType(bytes('\xff\xd8\xff\xe0'))).toBe('image/jpeg');
    expect(findImageType(bytes('GIF89a'))).toBe('image/gif');
    expect(findImageType(bytes('RIFF\x01\x02\n\x04WEBPVP8 '))).toBe('image/webp');
  });

  it('knows nothing else, also not a file that can run scripts', () => {
    expect(findImageType(HTML)).toBeUndefined();
    expect(findImageType(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeUndefined();
    expect(findImageType(bytes(' GIF89a'))).toBeUndefined();
    expect(findImageType(bytes('RIFF....WAVEfmt '))).toBeUndefined();
    expect(findImageType(bytes(''))).toBeUndefined();
  });
});

/** Keeps files in memory. The real one has tests of its own. */
const createMemoryStorage = () => {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const storage: Storage = {
    uploadAddress: async (key, { type, size }) => ({
      url: `https://files.test/${key}?size=${size}`,
      headers: { 'content-type': type },
    }),
    downloadAddress: async (key, type) => `https://files.test/${key}?type=${type}`,
    readStart: async (key, length) => {
      const file = files.get(key);
      return file ? { start: file.slice(0, length), size: file.length } : null;
    },
    put: async (key, file) => void files.set(key, file),
    remove: async (key) => void files.delete(key),
    prepare: async () => undefined,
  };
  return { files, storage };
};

const authenticate: RequestHandler = (req, _res, next) => {
  const id = req.get('x-test-user');
  if (!id) throw ApiError.unauthorized();
  req.user = { id, name: 'Test', email: 'test@example.test' };
  next();
};

describe.runIf(appUrl && ownerUrl)('images', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 5 });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');
  const db = connect(appUrl ?? '');
  const documentsService = createDocumentsService(db);
  const { files, storage } = createMemoryStorage();
  let web: (address: string) => Promise<Uint8Array<ArrayBuffer>>;

  const [alice, bob] = [randomUUID(), randomUUID()];
  let server: Server;
  let base: string;
  let doc: string;
  let bobsDoc: string;

  beforeAll(async () => {
    await tableOwner
      .insert(user)
      .values([alice, bob].map((id) => ({ id, name: 'Test', email: `${id}@example.test` })));
    const app = express();
    app.use(express.json());
    const options = { db, documents: documentsService };
    const service = createImagesService({
      ...options,
      storage,
      fetchFile: (address) => web(address),
    });
    app.use('/v1/documents', createDocumentImagesRoutes(service, authenticate));
    app.use('/v1/images', createImagesRoutes(service, authenticate));
    app.use('/none', createDocumentImagesRoutes(createImagesService(options), authenticate));
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    files.clear();
    web = () => Promise.reject(new Error('not set'));
    doc = (await documentsService.create(alice, { title: '' })).id;
    bobsDoc = (await documentsService.create(bob, { title: '' })).id;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await tableOwner.delete(images).where(inArray(images.ownerId, [alice, bob]));
    await tableOwner.delete(documents).where(inArray(documents.ownerId, [alice, bob]));
    await tableOwner.delete(user).where(inArray(user.id, [alice, bob]));
    await Promise.all(pools.map((pool) => pool.end()));
  });

  const send = async (person: string | null, method: string, path: string, body?: object) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { 'content-type': 'application/json', ...(person && { 'x-test-user': person }) },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    const isJson = res.headers.get('content-type')?.includes('json');
    return {
      status: res.status,
      location: res.headers.get('location'),
      body: (isJson ? JSON.parse(text) : text) as unknown,
    };
  };
  const code = ({ status, body }: { status: number; body: unknown }) => [
    status,
    ErrorBody.parse(body).code,
  ];
  const start = (person: string, documentId: string, id: string, extra = {}) =>
    send(person, 'POST', `/v1/documents/${documentId}/images`, {
      id,
      type: 'image/png',
      size: PNG.length,
      ...extra,
    });
  const finish = (person: string, id: string) => send(person, 'POST', `/v1/images/${id}/uploaded`);
  /** An image that is ready. */
  const add = async (person: string, documentId: string): Promise<string> => {
    const id = randomUUID();
    await start(person, documentId, id);
    files.set(`images/${id}`, PNG);
    expect((await finish(person, id)).status).toBe(200);
    return id;
  };

  it('is sent to the storage, checked, and then opened', async () => {
    const id = randomUUID();
    const started = await start(alice, doc, id);
    expect(started.status).toBe(201);
    expect(ImageUpload.parse(started.body)).toEqual({
      url: `https://files.test/images/${id}?size=${PNG.length}`,
      headers: { 'content-type': 'image/png' },
    });
    expect(Image.parse((await send(alice, 'GET', `/v1/images/${id}`)).body).uploaded).toBe(false);
    expect(code(await send(alice, 'GET', `/v1/images/${id}/file`))).toEqual([404, 'not_found']);
    expect(code(await finish(alice, id))).toEqual([409, 'not_uploaded']);

    files.set(`images/${id}`, PNG);
    expect(Image.parse((await finish(alice, id)).body)).toEqual({ id, uploaded: true });
    expect((await finish(alice, id)).status).toBe(200);
    expect(await send(alice, 'GET', `/v1/images/${id}/file`)).toMatchObject({
      status: 302,
      location: `https://files.test/images/${id}?type=image/png`,
    });
    expect(code(await start(alice, doc, id))).toEqual([409, 'already_uploaded']);
  });

  it('can be started again until its file is there', async () => {
    const id = randomUUID();
    const all = await Promise.all([1, 2, 3].map(() => start(alice, doc, id)));
    expect(all.map(({ status }) => status)).toEqual([201, 201, 201]);
  });

  it('refuses a file that is not an image, whatever it was called, and deletes it', async () => {
    const id = randomUUID();
    await start(alice, doc, id);
    files.set(`images/${id}`, HTML);
    expect(code(await finish(alice, id))).toEqual([400, 'not_an_image']);
    expect(files.size).toBe(0);
    expect((await send(alice, 'GET', `/v1/images/${id}/file`)).status).toBe(404);
  });

  it('keeps the type that was found, not the one that was named', async () => {
    const id = randomUUID();
    await start(alice, doc, id, { type: 'image/gif' });
    files.set(`images/${id}`, PNG);
    await finish(alice, id);
    const { location } = await send(alice, 'GET', `/v1/images/${id}/file`);
    expect(location).toContain('type=image/png');
  });

  it.each([
    { size: MAX_IMAGE_BYTES + 1 },
    { size: 0 },
    { size: 1.5 },
    { type: 'image/svg+xml' },
    { id: '../other' },
  ])('refuses to start with %j', async (extra) => {
    expect(code(await start(alice, doc, randomUUID(), extra))).toEqual([400, 'bad_request']);
  });

  it('tells nobody else that a document or an image exists', async () => {
    const id = await add(alice, doc);
    const pending = randomUUID();
    await start(alice, doc, pending);
    files.set(`images/${pending}`, PNG);
    const nothing = [404, 'not_found'];
    expect(code(await start(bob, doc, randomUUID()))).toEqual(nothing);
    const copy = { id: randomUUID(), address: 'https://example.com/a.png' };
    expect(code(await send(bob, 'POST', `/v1/documents/${doc}/images/copy`, copy))).toEqual(
      nothing,
    );
    for (const path of [id, `${id}/file`, randomUUID(), 'x', 'x/file']) {
      expect(code(await send(bob, 'GET', `/v1/images/${path}`))).toEqual(nothing);
    }
    expect(code(await finish(bob, pending))).toEqual(nothing);
    expect(code(await finish(bob, id))).toEqual(nothing);
    for (const path of [id, `${id}/file`]) {
      expect((await send(null, 'GET', `/v1/images/${path}`)).status).toBe(401);
    }
  });

  it("can't take over an image, or move one to another document", async () => {
    const id = randomUUID();
    await start(alice, doc, id);
    expect(code(await start(bob, bobsDoc, id))).toEqual([409, 'conflict']);
    const other = (await documentsService.create(alice, { title: '' })).id;
    expect(code(await start(alice, other, id))).toEqual([409, 'conflict']);
    const [row] = await tableOwner.select().from(images).where(eq(images.id, id));
    expect(row).toMatchObject({ ownerId: alice, documentId: doc, type: null, size: null });
  });

  it('can be seen but not added while the document is in the trash', async () => {
    const id = await add(alice, doc);
    await documentsService.trash(alice, doc);
    expect((await send(alice, 'GET', `/v1/images/${id}/file`)).status).toBe(302);
    expect(code(await start(alice, doc, randomUUID()))).toEqual([404, 'not_found']);
  });

  describe('from a web address', () => {
    const copy = (id: string, address = 'https://example.com/a.png') =>
      send(alice, 'POST', `/v1/documents/${doc}/images/copy`, { id, address });

    it('is kept in the storage, and got only once', async () => {
      const id = randomUUID();
      const asked: string[] = [];
      web = async (address) => {
        asked.push(address);
        return PNG;
      };
      expect(Image.parse((await copy(id)).body)).toEqual({ id, uploaded: true });
      expect((await copy(id)).status).toBe(201);
      expect(asked).toEqual(['https://example.com/a.png']);
      expect(files.get(`images/${id}`)).toEqual(PNG);
    });

    it('says the same whatever went wrong there, and can be tried again', async () => {
      const id = randomUUID();
      web = () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.7:80'));
      const failed = await copy(id);
      expect(code(failed)).toEqual([400, 'not_reachable']);
      expect(JSON.stringify(failed.body)).not.toContain('10.0.0.7');
      web = async () => HTML;
      expect(code(await copy(id))).toEqual([400, 'not_an_image']);
      expect(files.size).toBe(0);
      web = async () => PNG;
      expect((await copy(id)).status).toBe(201);
    });

    it.each(['file:///etc/passwd', 'ftp://example.com/a.png', 'data:image/png;base64,AA', 'a'])(
      'refuses %s',
      async (address) => {
        expect(code(await copy(randomUUID(), address))).toEqual([400, 'bad_request']);
      },
    );
  });

  it('answers that images are not available when no storage is set up', async () => {
    const body = { id: randomUUID(), type: 'image/png', size: 10 };
    expect(code(await send(alice, 'POST', `/none/${doc}/images`, body))).toEqual([
      503,
      'unavailable',
    ]);
  });

  it('keeps the rules in the database too', async () => {
    const id = await add(alice, doc);
    const asBob = await withUser(db, bob, (tx) => tx.select().from(images));
    expect(asBob).toEqual([]);
    const row = { id: randomUUID(), storageKey: randomUUID() };
    const denied = (work: Promise<unknown>) => expect(work).rejects.toThrow();
    await denied(
      withUser(db, bob, (tx) =>
        tx.insert(images).values({ ...row, ownerId: bob, documentId: doc }),
      ),
    );
    await denied(
      withUser(db, bob, (tx) =>
        tx.insert(images).values({ ...row, ownerId: alice, documentId: bobsDoc }),
      ),
    );
    await denied(withUser(db, alice, (tx) => tx.delete(images).where(eq(images.id, id))));
    await denied(withUser(db, alice, (tx) => tx.update(images).set({ documentId: bobsDoc })));
    const changed = await withUser(db, bob, (tx) =>
      tx.update(images).set({ type: 'text/html', size: 1 }).returning(),
    );
    expect(changed).toEqual([]);
  });

  it('is still known after its document is deleted, so that its file can be found', async () => {
    const id = await add(alice, doc);
    await tableOwner.execute(sql`delete from documents where id = ${doc}`);
    const [row] = await tableOwner.select().from(images).where(eq(images.id, id));
    expect(row).toMatchObject({ documentId: null, storageKey: `images/${id}` });
    expect((await send(alice, 'GET', `/v1/images/${id}`)).status).toBe(404);
  });
});
