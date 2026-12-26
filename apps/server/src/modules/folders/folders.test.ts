import {
  ChangedDocuments,
  Document,
  DocumentList,
  ErrorBody,
  Folder,
  FolderList,
  MAX_FOLDER_LEVELS,
  MAX_FOLDERS,
} from '@nib0/contracts';
import { eq, inArray } from 'drizzle-orm';
import express, { type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, withUser, type Db } from '../../common/config/db';
import { errorHandler } from '../../common/middleware/error.middleware';
import { noRequestLimits } from '../../common/middleware/limit.middleware';
import ApiError from '../../common/utils/api-error';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { createCollabRepository } from '../collab/collab.repository';
import { createDocumentsRoutes, createNewDocumentRoutes } from '../documents/documents.routes';
import { createDocumentsService } from '../documents/documents.service';
import { documents } from '../documents/documents.tables';
import createFoldersRoutes from './folders.routes';
import { createFoldersService } from './folders.service';
import { folders } from './folders.tables';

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

const errorCode = async (query: Promise<unknown>): Promise<string | undefined> => {
  try {
    await query;
    return undefined;
  } catch (error) {
    return ((error as Error).cause as { code?: string } | undefined)?.code;
  }
};
const NO_PRIVILEGE_OR_POLICY = '42501';
const NO_SUCH_ROW = '23503';

describe.runIf(appUrl && systemUrl && ownerUrl)('/v1/folders', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 8 });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');
  const appDb = connect(appUrl ?? '');
  const system = connect(systemUrl ?? '');
  const people: string[] = [];
  let accessChanges: string[] = [];
  let server: Server;
  let base: string;
  /** New for each test, because of the limits. */
  let alice: string;
  let bob: string;

  const newPerson = async (): Promise<string> => {
    const id = randomUUID();
    people.push(id);
    await tableOwner.insert(user).values({ id, name: 'Test', email: `${id}@example.test` });
    return id;
  };

  beforeAll(async () => {
    const onAccessChange = (id: string) => void accessChanges.push(id);
    const loadUpdates = createCollabRepository(system).load;
    const service = createDocumentsService(appDb, { onAccessChange, loadUpdates });
    const app = express();
    app.use('/v1/documents', createNewDocumentRoutes(service, authenticate, noRequestLimits));
    app.use(express.json());
    app.use('/v1/documents', createDocumentsRoutes(service, authenticate, noRequestLimits));
    const ofFolders = createFoldersService(appDb, { onAccessChange });
    app.use('/v1/folders', createFoldersRoutes(ofFolders, authenticate));
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  });
  beforeEach(async () => {
    [alice, bob] = [await newPerson(), await newPerson()];
    accessChanges = [];
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await tableOwner.delete(documents).where(inArray(documents.ownerId, people));
    // The folders go with their owners.
    await tableOwner.delete(user).where(inArray(user.id, people));
    expect(await tableOwner.select().from(folders).where(inArray(folders.ownerId, people))).toEqual(
      [],
    );
    await Promise.all(pools.map((pool) => pool.end()));
  });

  const send = async (person: string, method: string, path: string, body?: object) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'x-test-user': person, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as unknown };
  };
  const code = ({ status, body }: { status: number; body: unknown }) => [
    status,
    ErrorBody.safeParse(body).data?.code,
  ];
  const newFolder = async (person: string, name: string, parentId: string | null = null) =>
    Folder.parse((await send(person, 'POST', '/folders', { name, parentId })).body);
  /** Each in the one before. */
  const newChain = async (person: string, length: number): Promise<Folder[]> => {
    const chain: Folder[] = [];
    while (chain.length < length) {
      chain.push(await newFolder(person, `Level ${chain.length + 1}`, chain.at(-1)?.id));
    }
    return chain;
  };
  const list = async (person: string) =>
    FolderList.parse((await send(person, 'GET', '/folders')).body).items;
  const move = (person: string, id: string, parentId: string | null) =>
    send(person, 'PATCH', `/folders/${id}`, { parentId });
  const newDocument = async (person: string, title: string, folderId: string | null = null) =>
    Document.parse((await send(person, 'POST', '/documents', { title, folderId })).body);
  const titles = async (person: string, query = '') =>
    DocumentList.parse((await send(person, 'GET', `/documents${query}`)).body).items.map(
      ({ title }) => title,
    );

  it('makes, renames and lists folders in folders', async () => {
    const clients = await newFolder(alice, '  Clients ');
    expect(clients).toMatchObject({ name: 'Clients', parentId: null });
    const asha = await newFolder(alice, 'Asha', clients.id);
    const renamed = await send(alice, 'PATCH', `/folders/${asha.id}`, { name: 'Asha B' });
    expect(renamed.body).toEqual({ id: asha.id, name: 'Asha B', parentId: clients.id });
    expect(await list(alice)).toHaveLength(2);
    expect(await list(alice)).toEqual(expect.arrayContaining([clients, renamed.body]));

    for (const body of [{}, { name: ' ' }, { name: 'a\nb' }, { parentId: 'x' }]) {
      expect(code(await send(alice, 'PATCH', `/folders/${asha.id}`, body))).toEqual([
        400,
        'bad_request',
      ]);
    }
    expect(code(await send(alice, 'POST', '/folders', {}))).toEqual([400, 'bad_request']);
    expect((await fetch(`${base}/folders`)).status).toBe(401);
  });

  it("answers a stranger as if the folder didn't exist", async () => {
    const mine = await newFolder(alice, 'Private');
    const inside = await newDocument(alice, 'Letter', mine.id);
    const own = await newDocument(bob, 'Own');
    const ownFolder = await newFolder(bob, 'Own');
    expect(await list(bob)).toEqual([ownFolder]);
    const refused = [
      send(bob, 'PATCH', `/folders/${mine.id}`, { name: 'Taken' }),
      send(bob, 'DELETE', `/folders/${mine.id}`),
      send(bob, 'POST', '/folders', { name: 'In yours', parentId: mine.id }),
      move(bob, ownFolder.id, mine.id),
      send(bob, 'POST', '/documents', { folderId: mine.id }),
      send(bob, 'PATCH', `/documents/${own.id}`, { folderId: mine.id }),
      send(bob, 'POST', '/documents/move', { ids: [own.id], folderId: mine.id }),
      send(alice, 'DELETE', `/folders/${randomUUID()}`),
      send(alice, 'DELETE', '/folders/x'),
    ];
    for (const answer of refused) expect(code(await answer)).toEqual([404, 'folder_not_found']);
    expect(await titles(bob, `?folderId=${mine.id}`)).toEqual([]);

    // Alice's document can't be taken into Bob's folder either.
    const taken = await send(bob, 'POST', '/documents/move', {
      ids: [inside.id, own.id],
      folderId: ownFolder.id,
    });
    expect(ChangedDocuments.parse(taken.body).ids).toEqual([own.id]);
    expect(
      code(await send(bob, 'PATCH', `/documents/${inside.id}`, { folderId: ownFolder.id })),
    ).toEqual([404, 'not_found']);
    expect(await list(alice)).toEqual([mine]);
    expect(await titles(alice, `?folderId=${mine.id}`)).toEqual(['Letter']);
  });

  it('the database refuses it as well', async () => {
    const mine = await newFolder(alice, 'Private');
    const ofBob = { ownerId: bob, schemaVersion: 1, folderId: mine.id };
    const asBob = <T>(work: Parameters<typeof withUser<T>>[2]) => withUser(appDb, bob, work);
    expect(await asBob((tx) => tx.select().from(folders))).toEqual([]);
    expect(await asBob((tx) => tx.delete(folders).returning())).toEqual([]);
    expect(await asBob((tx) => tx.update(folders).set({ name: 'x' }).returning())).toEqual([]);
    expect(await errorCode(asBob((tx) => tx.insert(documents).values(ofBob)))).toBe(NO_SUCH_ROW);
    const nested = { ownerId: bob, name: 'x', parentId: mine.id };
    expect(await errorCode(asBob((tx) => tx.insert(folders).values(nested)))).toBe(NO_SUCH_ROW);
    const forged = { ownerId: alice, name: 'x' };
    const refused = [
      asBob((tx) => tx.insert(folders).values(forged)),
      withUser(appDb, alice, (tx) => tx.update(folders).set({ ownerId: bob })),
      system.select().from(folders),
      system.select({ folderId: documents.folderId }).from(documents),
    ];
    expect(await Promise.all(refused.map(errorCode))).toEqual(
      refused.map(() => NO_PRIVILEGE_OR_POLICY),
    );
    expect(await appDb.select().from(folders)).toEqual([]);
  });

  it('moves a folder with what is inside, but never into itself', async () => {
    const [top, middle, bottom] = await newChain(alice, 3);
    const other = await newFolder(alice, 'Other');
    for (const parentId of [top!.id, middle!.id, bottom!.id]) {
      expect(code(await move(alice, top!.id, parentId))).toEqual([409, 'folder_in_itself']);
    }
    expect((await move(alice, middle!.id, other.id)).body).toMatchObject({ parentId: other.id });
    expect((await list(alice)).find(({ id }) => id === bottom!.id)?.parentId).toBe(middle!.id);
    // Now it is no longer inside.
    expect((await move(alice, top!.id, bottom!.id)).status).toBe(200);
    expect((await move(alice, middle!.id, null)).body).toMatchObject({ parentId: null });
  });

  it("two moves at once can't make a circle", async () => {
    for (let round = 0; round < 5; round++) {
      const [a, b] = [await newFolder(alice, 'A'), await newFolder(alice, 'B')];
      const answers = await Promise.all([move(alice, a.id, b.id), move(alice, b.id, a.id)]);
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    }
  });

  it('stops at the deepest level, also for what moves along', async () => {
    const chain = await newChain(alice, MAX_FOLDER_LEVELS);
    const [first, second] = chain;
    const last = chain.at(-1)!;
    const deeper = { name: 'Too deep', parentId: last.id };
    expect(code(await send(alice, 'POST', '/folders', deeper))).toEqual([409, 'too_deep']);

    const pair = await newChain(alice, 2);
    expect(code(await move(alice, pair[0]!.id, chain.at(-2)!.id))).toEqual([409, 'too_deep']);
    expect((await move(alice, pair[0]!.id, chain.at(-3)!.id)).status).toBe(200);
    // One level up makes room for one more.
    expect((await move(alice, second!.id, null)).status).toBe(200);
    expect((await send(alice, 'POST', '/folders', deeper)).status).toBe(201);
    expect(code(await move(alice, second!.id, first!.id))).toEqual([409, 'too_deep']);
  });

  it('has a most, also when several are made at once', async () => {
    await tableOwner
      .insert(folders)
      .values(Array.from({ length: MAX_FOLDERS - 1 }, () => ({ ownerId: alice, name: 'x' })));
    const answers = await Promise.all(
      [1, 2, 3].map(() => send(alice, 'POST', '/folders', { name: 'Last' })),
    );
    expect(answers.map(code).sort()).toEqual([
      [201, undefined],
      [409, 'too_many_folders'],
      [409, 'too_many_folders'],
    ]);
  });

  it('puts documents in folders without counting it as an edit', async () => {
    const [clients, asha] = await newChain(alice, 2);
    const letter = await newDocument(alice, 'Letter', clients!.id);
    expect(letter.folderId).toBe(clients!.id);
    const note = await newDocument(alice, 'Note');
    expect(note.folderId).toBeNull();
    expect(await titles(alice)).toEqual(['Note', 'Letter']);
    // Not what is in the folders inside it.
    expect(await titles(alice, `?folderId=${clients!.id}`)).toEqual(['Letter']);

    const moved = await send(alice, 'PATCH', `/documents/${letter.id}`, { folderId: asha!.id });
    expect(moved.body).toEqual({ ...letter, folderId: asha!.id });
    expect(await titles(alice, `?folderId=${clients!.id}`)).toEqual([]);
    const both = { folderId: null, title: 'Letter 2' };
    const renamed = Document.parse(
      (await send(alice, 'PATCH', `/documents/${letter.id}`, both)).body,
    );
    expect(renamed).toMatchObject(both);
    expect(renamed.updatedAt > letter.updatedAt).toBe(true);
    expect(code(await send(alice, 'PATCH', `/documents/${letter.id}`, {}))).toEqual([
      400,
      'bad_request',
    ]);
    const gone = { folderId: randomUUID() };
    expect(code(await send(alice, 'POST', '/documents', gone))).toEqual([404, 'folder_not_found']);
    expect(accessChanges).toEqual([]);
  });

  it('moves several at once, but none in the trash', async () => {
    const folder = await newFolder(alice, 'Clients');
    const [a, b, trashed] = [
      await newDocument(alice, 'A'),
      await newDocument(alice, 'B'),
      await newDocument(alice, 'C'),
    ];
    await send(alice, 'POST', `/documents/${trashed.id}/trash`);
    const ids = [a.id, b.id, trashed.id, randomUUID()];
    const { body } = await send(alice, 'POST', '/documents/move', { ids, folderId: folder.id });
    expect(ChangedDocuments.parse(body).ids.sort()).toEqual([a.id, b.id].sort());
    expect(await titles(alice, `?folderId=${folder.id}`)).toEqual(['B', 'A']);
    await send(alice, 'POST', '/documents/move', { ids: [a.id], folderId: null });
    expect(await titles(alice, `?folderId=${folder.id}`)).toEqual(['B']);
  });

  it('lists a folder page by page', async () => {
    const folder = await newFolder(alice, 'Many');
    for (const title of ['A', 'B', 'C']) await newDocument(alice, title, folder.id);
    await newDocument(alice, 'Elsewhere');
    const query = `/documents?folderId=${folder.id}&limit=2`;
    const first = DocumentList.parse((await send(alice, 'GET', query)).body);
    expect(first.items.map(({ title }) => title)).toEqual(['C', 'B']);
    const second = await send(alice, 'GET', `${query}&cursor=${first.nextCursor}`);
    expect(DocumentList.parse(second.body)).toMatchObject({
      items: [{ title: 'A' }],
      nextCursor: null,
    });
  });

  it('a copy and a restored document are in the same folder', async () => {
    const folder = await newFolder(alice, 'Clients');
    const letter = await newDocument(alice, 'Letter', folder.id);
    const copy = await send(alice, 'POST', `/documents/${letter.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(Document.parse(copy.body).folderId).toBe(folder.id);
    await send(alice, 'POST', `/documents/${letter.id}/trash`);
    const restored = await send(alice, 'POST', `/documents/${letter.id}/restore`);
    expect(Document.parse(restored.body).folderId).toBe(folder.id);
  });

  it('deleting a folder deletes those inside, and trashes their documents', async () => {
    const [clients, asha] = await newChain(alice, 2);
    const other = await newFolder(alice, 'Other');
    const [a, b, earlier, outside] = [
      await newDocument(alice, 'A', clients!.id),
      await newDocument(alice, 'B', asha!.id),
      await newDocument(alice, 'Earlier', asha!.id),
      await newDocument(alice, 'Outside', other.id),
    ];
    const trashed = Document.parse(
      (await send(alice, 'POST', `/documents/${earlier.id}/trash`)).body,
    );
    accessChanges = [];

    const answer = await send(alice, 'DELETE', `/folders/${clients!.id}`);
    expect(ChangedDocuments.parse(answer.body).ids.sort()).toEqual([a.id, b.id].sort());
    expect(accessChanges.sort()).toEqual([a.id, b.id].sort());
    expect(await list(alice)).toEqual([other]);
    expect(await titles(alice)).toEqual(['Outside']);
    expect(outside.folderId).toBe(other.id);

    // Restored, they are under All documents. The first date in the trash stays.
    const [row] = await tableOwner.select().from(documents).where(eq(documents.id, earlier.id));
    expect(row).toMatchObject({ folderId: null, deletedAt: new Date(trashed.deletedAt!) });
    const restored = await send(alice, 'POST', `/documents/${b.id}/restore`);
    expect(restored.body).toMatchObject({ folderId: null, deletedAt: null });
  });

  it('a folder that is deleted at the same moment never loses a document', async () => {
    for (let round = 0; round < 5; round++) {
      const folder = await newFolder(alice, 'Going');
      const { id } = await newDocument(alice, 'Moving');
      const [deleted, moved, made] = await Promise.all([
        send(alice, 'DELETE', `/folders/${folder.id}`),
        send(alice, 'PATCH', `/documents/${id}`, { folderId: folder.id }),
        send(alice, 'POST', '/documents', { title: 'New', folderId: folder.id }),
      ]);
      expect(deleted.status).toBe(200);
      expect([200, 404]).toContain(moved.status);
      expect([201, 404]).toContain(made.status);
      const [row] = await tableOwner.select().from(documents).where(eq(documents.id, id));
      expect(row?.folderId).toBeNull();
      // In the trash if it got there in time, and otherwise where it was.
      expect(row?.deletedAt !== null).toBe(moved.status === 200);
    }
  });
});
