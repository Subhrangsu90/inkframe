import { ErrorBody, Image, ImageUpload, LinkedImages, MAX_IMAGE_BYTES } from '@nib0/contracts';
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
import { noRequestLimits } from '../../common/middleware/limit.middleware';
import ApiError from '../../common/utils/api-error';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { createDocumentsService } from '../documents/documents.service';
import { documents } from '../documents/documents.tables';
import { findImageType } from './images.file-type';
import { createDocumentImagesRoutes, createImagesRoutes } from './images.routes';
import { createImagesService } from './images.service';
import { documentImages, images } from './images.tables';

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
    app.use('/v1/documents', createDocumentImagesRoutes(service, authenticate, noRequestLimits));
    app.use('/v1/images', createImagesRoutes(service, authenticate));
    app.use(
      '/none',
      createDocumentImagesRoutes(createImagesService(options), authenticate, noRequestLimits),
    );
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    files.clear();
    web = () => Promise.reject(new Error('not set'));
    doc = (await documentsService.create(alice, { title: '', folderId: null })).id;
    bobsDoc = (await documentsService.create(bob, { title: '', folderId: null })).id;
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
  const link = (person: string | null, documentId: string, ...imageIds: string[]) =>
    send(person, 'POST', `/v1/documents/${documentId}/images/link`, { imageIds });
  /** The documents that show an image, whoever they belong to. */
  const shownBy = async (id: string): Promise<string[]> => {
    const rows = await tableOwner
      .select()
      .from(documentImages)
      .where(eq(documentImages.imageId, id));
    return rows.map(({ documentId }) => documentId);
  };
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
    const other = (await documentsService.create(alice, { title: '', folderId: null })).id;
    expect(code(await start(alice, other, id))).toEqual([409, 'conflict']);
    const [row] = await tableOwner.select().from(images).where(eq(images.id, id));
    expect(row).toMatchObject({ ownerId: alice, type: null, size: null });
    expect(await shownBy(id)).toEqual([doc]);
  });

  it('can be seen but not added while the document is in the trash', async () => {
    const id = await add(alice, doc);
    await documentsService.trash(alice, doc);
    expect((await send(alice, 'GET', `/v1/images/${id}/file`)).status).toBe(302);
    expect(code(await start(alice, doc, randomUUID()))).toEqual([404, 'not_found']);
  });

  describe('in a second document', () => {
    let second: string;
    beforeEach(async () => {
      second = (await documentsService.create(alice, { title: '', folderId: null })).id;
    });
    const linked = ({ body }: { body: unknown }) => LinkedImages.parse(body).imageIds.sort();

    it('stays there when the first one is deleted', async () => {
      const id = await add(alice, doc);
      expect(linked(await link(alice, second, id))).toEqual([id]);
      expect((await shownBy(id)).sort()).toEqual([doc, second].sort());
      await tableOwner.delete(documents).where(eq(documents.id, doc));
      expect((await send(alice, 'GET', `/v1/images/${id}/file`)).status).toBe(302);
      await tableOwner.delete(documents).where(eq(documents.id, second));
      expect((await send(alice, 'GET', `/v1/images/${id}/file`)).status).toBe(404);
    });

    it('can be asked for again, and at the same time', async () => {
      const id = await add(alice, doc);
      const all = await Promise.all([1, 2, 3].map(() => link(alice, second, id)));
      expect(all.map(linked)).toEqual([[id], [id], [id]]);
      expect(await shownBy(id)).toHaveLength(2);
    });

    it('leaves out what this person can not open, and says nothing more about it', async () => {
      const id = await add(alice, doc);
      const bobs = await add(bob, bobsDoc);
      expect(linked(await link(alice, second, id, bobs, randomUUID()))).toEqual([id]);
      expect(await shownBy(bobs)).toEqual([bobsDoc]);
      expect((await send(alice, 'GET', `/v1/images/${bobs}`)).status).toBe(404);
    });

    it("is refused for someone else's document, one in the trash, and nobody", async () => {
      const id = await add(alice, doc);
      expect(code(await link(alice, bobsDoc, id))).toEqual([404, 'not_found']);
      await documentsService.trash(alice, second);
      expect(code(await link(alice, second, id))).toEqual([404, 'not_found']);
      expect((await link(null, doc, id)).status).toBe(401);
      expect(await shownBy(id)).toEqual([doc]);
    });

    it('takes 1 to 100 ids', async () => {
      const ids = (count: number) => Array.from({ length: count }, () => randomUUID());
      expect((await link(alice, second, ...ids(100))).status).toBe(200);
      for (const wrong of [[], ids(101), ['x']]) {
        expect(code(await link(alice, second, ...wrong))).toEqual([400, 'bad_request']);
      }
    });

    it('can not be uploaded again from there', async () => {
      const id = randomUUID();
      await start(alice, doc, id);
      await link(alice, second, id);
      expect((await start(alice, second, id)).status).toBe(201);
      files.set(`images/${id}`, PNG);
      await finish(alice, id);
      expect(code(await start(alice, second, id))).toEqual([409, 'already_uploaded']);
    });
  });

  it('that the server before `document_images` added can be opened and linked too', async () => {
    const id = randomUUID();
    const old = { ownerId: alice, documentId: doc, type: 'image/png', size: 1 };
    await tableOwner.insert(images).values({ id, storageKey: `images/${id}`, ...old });
    expect((await send(alice, 'GET', `/v1/images/${id}/file`)).status).toBe(302);
    expect((await send(bob, 'GET', `/v1/images/${id}/file`)).status).toBe(404);
    const second = (await documentsService.create(alice, { title: '', folderId: null })).id;
    await link(bob, bobsDoc, id);
    await link(alice, second, id);
    expect(await shownBy(id)).toEqual([second]);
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
    expect(asBob.filter(({ ownerId }) => ownerId !== bob)).toEqual([]);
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
    // The links too: not from a stranger's image, not into a stranger's document.
    const bobs = await add(bob, bobsDoc);
    const linkAs = (person: string, documentId: string, imageId: string) =>
      withUser(db, person, (tx) => tx.insert(documentImages).values({ documentId, imageId }));
    await denied(linkAs(bob, bobsDoc, id));
    await denied(linkAs(bob, doc, bobs));
    await denied(linkAs(bob, doc, id));
    expect(await withUser(db, bob, (tx) => tx.select().from(documentImages))).not.toContainEqual(
      expect.objectContaining({ imageId: id }),
    );
    await denied(withUser(db, alice, (tx) => tx.delete(documentImages)));
    const canOpen = async (person: string) => {
      const { rows } = await withUser(db, person, (tx) =>
        tx.execute<{ yes: boolean }>(sql`select can_open_image(${id}) as yes`),
      );
      return rows[0]?.yes;
    };
    expect([await canOpen(alice), await canOpen(bob)]).toEqual([true, false]);
    const changed = await withUser(db, bob, (tx) =>
      tx.update(images).set({ type: 'text/html', size: 1 }).where(eq(images.id, id)).returning(),
    );
    expect(changed).toEqual([]);
  });

  it('is still known after its document is deleted, so that its file can be found', async () => {
    const id = await add(alice, doc);
    await tableOwner.execute(sql`delete from documents where id = ${doc}`);
    const [row] = await tableOwner.select().from(images).where(eq(images.id, id));
    expect(row).toMatchObject({ ownerId: alice, storageKey: `images/${id}` });
    expect(await shownBy(id)).toEqual([]);
    expect((await send(alice, 'GET', `/v1/images/${id}`)).status).toBe(404);
  });
});
