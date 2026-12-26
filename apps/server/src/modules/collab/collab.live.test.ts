import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { SCHEMA_VERSION, type Migration } from '@nib0-ui/model';
import { CollabServerMessage, CollabToken, ErrorBody } from '@nib0/contracts';
import { eq, inArray } from 'drizzle-orm';
import express, { type RequestHandler } from 'express';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';
import { createDb, type Db } from '../../common/config/db';
import { createValkey } from '../../common/config/queue';
import { errorHandler } from '../../common/middleware/error.middleware';
import { noRequestLimits } from '../../common/middleware/limit.middleware';
import ApiError from '../../common/utils/api-error';
import { output } from '../../common/utils/logger';
import { serviceUrl } from '../../test/services';
import { user } from '../auth/auth.tables';
import { createDocumentsRoutes } from '../documents/documents.routes';
import { createDocumentsService } from '../documents/documents.service';
import { documents } from '../documents/documents.tables';
import { createCollabLive, type CollabLive } from './collab.live';
import { createCollabRepository, type CollabRepository } from './collab.repository';
import createCollabRoutes from './collab.routes';
import { createCollabService } from './collab.service';
import { documentUpdates } from './collab.tables';
import { createCollabTokens } from './collab.tokens';

const appUrl = serviceUrl('DATABASE_URL');
const systemUrl = serviceUrl('DATABASE_SYSTEM_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');
const valkeyUrl = serviceUrl('VALKEY_URL');
/** The version after this one, as a newer app or server has. */
const NEXT = SCHEMA_VERSION + 1;
const ORIGIN = 'http://localhost:4200';

/**
 * Browsers send `Origin` by themselves, and never throw when a connection is closed
 * while it opens. Without the listener, that stops the whole test run.
 */
class BrowserSocket extends WebSocket {
  constructor(url: string) {
    super(url, { origin: ORIGIN });
    this.on('error', () => undefined);
  }
}

/** Stands in for `authenticate`, which has its own tests: the header is the user id. */
const authenticate: RequestHandler = (req, _res, next) => {
  const id = req.get('x-test-user');
  if (!id) throw ApiError.unauthorized();
  req.user = { id, name: 'Test', email: 'test@example.test' };
  next();
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

describe.runIf(appUrl && systemUrl && ownerUrl && valkeyUrl)('live editing', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 5 });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');
  const appDb = connect(appUrl ?? '');
  const stored = createCollabRepository(connect(systemUrl ?? ''));
  const alice = randomUUID();
  const bob = randomUUID();
  let valkey: Redis;

  beforeAll(async () => {
    valkey = createValkey(valkeyUrl!, { failFast: true });
    await tableOwner
      .insert(user)
      .values([alice, bob].map((id) => ({ id, name: 'Test', email: `${id}@example.test` })));
  });
  afterAll(async () => {
    await tableOwner.delete(documents).where(inArray(documents.ownerId, [alice, bob]));
    await tableOwner.delete(user).where(inArray(user.id, [alice, bob]));
    valkey.disconnect();
    await Promise.all(pools.map((pool) => pool.end()));
  });

  const running: (() => Promise<void>)[] = [];
  const start = async (
    repository: CollabRepository = stored,
    {
      supported,
      ...limits
    }: { maxWaitingBytes?: number; maxDocumentBytes?: number; supported?: number } = {},
  ) => {
    let live: CollabLive | undefined = undefined;
    const documentsService = createDocumentsService(appDb, {
      onAccessChange: (id) => live?.accessChanged(id),
      loadUpdates: stored.load,
    });
    const service = createCollabService({
      documents: documentsService,
      tokens: createCollabTokens(valkey),
      repository,
      supported,
    });
    live = createCollabLive({
      appOrigin: ORIGIN,
      service,
      repository,
      upgradeGraceMs: 200,
      ...limits,
    });
    const app = express();
    app.use(express.json());
    app.use('/v1/documents', createCollabRoutes(service, authenticate));
    app.use(
      '/v1/documents',
      createDocumentsRoutes(documentsService, authenticate, noRequestLimits),
    );
    app.use(errorHandler);
    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    live.attach(server);
    const address = `127.0.0.1:${(server.address() as AddressInfo).port}`;

    const post = async (person: string | null, path: string, schemaVersion = SCHEMA_VERSION) => {
      const res = await fetch(`http://${address}/v1/documents/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(person && { 'x-test-user': person }) },
        body: JSON.stringify({ schemaVersion }),
      });
      return { status: res.status, body: (await res.json()) as unknown };
    };
    /** The stored text, as the browser asks for it while the editor's code is on its way. */
    const readState = async (
      id: string,
      person = alice,
      schemaVersion: unknown = SCHEMA_VERSION,
    ) => {
      const path = `${id}/state?schemaVersion=${String(schemaVersion)}`;
      const res = await fetch(`http://${address}/v1/documents/${path}`, {
        headers: { 'x-test-user': person },
      });
      if (!res.ok) return [res.status, ErrorBody.parse(await res.json()).code];
      const doc = new Doc();
      applyUpdate(doc, new Uint8Array(await res.arrayBuffer()));
      return { text: doc.getText('t').toString(), encoding: res.headers.get('content-encoding') };
    };
    const newToken = async (
      id: string,
      person = alice,
      schemaVersion = SCHEMA_VERSION,
    ): Promise<CollabToken> =>
      CollabToken.parse((await post(person, `${id}/collab-token`, schemaVersion)).body);

    let stopped: Promise<void> | undefined;
    const stop = () =>
      (stopped ??= (async () => {
        const closed = new Promise((resolve) => server.close(resolve));
        await live.close(1_000);
        await closed;
      })());
    running.push(stop);

    /** One browser tab. Without a token it asks for one each time it connects. */
    const open = (id: string, token?: string, schemaVersion = SCHEMA_VERSION) => {
      const doc = new Doc();
      const messages: CollabServerMessage[] = [];
      const refusals: string[] = [];
      let closes = 0;
      const socket = new HocuspocusProviderWebsocket({
        url: `ws://${address}/collab`,
        WebSocketPolyfill: BrowserSocket,
        delay: 50,
        minDelay: 50,
      });
      const provider = new HocuspocusProvider({
        name: id,
        document: doc,
        websocketProvider: socket,
        token: token ?? (async () => (await newToken(id, alice, schemaVersion)).token),
        onStateless: ({ payload }) =>
          void messages.push(CollabServerMessage.parse(JSON.parse(payload))),
        onAuthenticationFailed: ({ reason }) => void refusals.push(reason),
        onClose: () => void closes++,
      });
      provider.attach();
      const close = () => {
        provider.destroy();
        socket.destroy();
      };
      running.push(async () => close());
      let id_ = 0;
      return {
        provider,
        refusals,
        messages,
        close,
        closes: () => closes,
        text: () => doc.getText('t').toString(),
        type: (text: string) => doc.getText('t').insert(doc.getText('t').length, text),
        erase: (count: number) => doc.getText('t').delete(0, count),
        ready: () => vi.waitFor(() => expect(provider.synced).toBe(true), 3_000),
        askSaved: () => {
          provider.sendStateless(JSON.stringify({ type: 'save', id: ++id_ }));
          return id_;
        },
        isSaved: (save: number) =>
          messages.some((message) => message.type === 'saved' && message.id === save),
      };
    };
    return { address, post, readState, newToken, open, stop };
  };

  const newDocument = async (): Promise<string> => {
    const [row] = await tableOwner
      .insert(documents)
      .values({ ownerId: alice, schemaVersion: SCHEMA_VERSION })
      .returning({ id: documents.id });
    return row!.id;
  };
  const storedRows = (id: string) =>
    tableOwner.select().from(documentUpdates).where(eq(documentUpdates.documentId, id));

  /** Storing waits until `release`, like a database that is behind. */
  const createSlowRepository = () => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const repository: CollabRepository = {
      ...stored,
      append: async (...args) => {
        await released;
        await stored.append(...args);
      },
    };
    return { repository, release };
  };

  let lines: string[] = [];
  beforeEach(() => {
    lines = [];
    vi.spyOn(output, 'write').mockImplementation((line) => void lines.push(line));
    // Hocuspocus prints refusals here; the running server sends them to the log.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(async () => {
    // Tabs first, or they would connect again.
    for (const stop of running.splice(0).reverse()) await stop();
    vi.restoreAllMocks();
  });

  it('passes edits on and stores them, with who made them', async () => {
    const id = await newDocument();
    const { open } = await start();
    const [one, two] = [open(id), open(id)];
    await Promise.all([one.ready(), two.ready()]);
    one.type('hello');
    await vi.waitFor(() => expect(two.text()).toBe('hello'));
    two.type(' world');
    await vi.waitFor(() => expect(one.text()).toBe('hello world'));
    const save = one.askSaved();
    await vi.waitFor(() => expect(one.isSaved(save)).toBe(true));
    const rows = await storedRows(id);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.userId))).toEqual(new Set([alice]));
  });

  it('opens a document again as it was saved, also on a new server', async () => {
    const id = await newDocument();
    const first = await start();
    const tab = first.open(id);
    await tab.ready();
    tab.type('hello world');
    tab.erase(6);
    const save = tab.askSaved();
    await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
    tab.close();
    await first.stop();

    const again = (await start()).open(id);
    await again.ready();
    expect(again.text()).toBe('world');
  });

  it('answers with what is stored, before there is a live connection', async () => {
    const id = await newDocument();
    const { open, readState } = await start();
    expect(await readState(id)).toEqual({ text: '', encoding: null });

    const tab = open(id);
    await tab.ready();
    // In several edits, so that they have to be put together.
    for (const text of ['hello', ' world', '!']) {
      tab.type(text);
      const save = tab.askSaved();
      await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
    }
    expect((await storedRows(id)).length).toBeGreaterThan(1);
    expect(await readState(id)).toEqual({ text: 'hello world!', encoding: null });

    tab.type('a'.repeat(5_000));
    const save = tab.askSaved();
    await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
    expect(await readState(id)).toEqual({
      text: `hello world!${'a'.repeat(5_000)}`,
      encoding: 'gzip',
    });
  });

  it('gives the stored text only to someone who can open the document', async () => {
    const id = await newDocument();
    const { readState } = await start();
    expect(await readState(id, bob)).toEqual([403, 'no_access']);
    expect(await readState(randomUUID())).toEqual([404, 'not_found']);
    expect(await readState('nonsense')).toEqual([404, 'not_found']);
    expect(await readState(id, alice, 'x')).toEqual([400, 'bad_request']);
  });

  it('says saved only after the edit is in the database', async () => {
    const id = await newDocument();
    const { repository, release } = createSlowRepository();
    const tab = (await start(repository)).open(id);
    await tab.ready();
    tab.type('hello');
    const save = tab.askSaved();
    await settle();
    expect(tab.isSaved(save)).toBe(false);
    release();
    await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
    expect(await storedRows(id)).toHaveLength(1);
  });

  it('shows edits that still wait to someone who opens the document', async () => {
    const id = await newDocument();
    const { repository, release } = createSlowRepository();
    const { open } = await start(repository);
    const tab = open(id);
    const watcher = open(id);
    await Promise.all([tab.ready(), watcher.ready()]);
    tab.type('hello');
    await vi.waitFor(() => expect(watcher.text()).toBe('hello'));
    tab.close();
    watcher.close();
    await settle();
    expect(await storedRows(id)).toHaveLength(0);

    const later = open(id);
    await later.ready();
    expect(later.text()).toBe('hello');
    release();
  });

  it('loses no edit while the database is behind', async () => {
    const id = await newDocument();
    const { repository, release } = createSlowRepository();
    const { open } = await start(repository, { maxWaitingBytes: 200 });
    const tab = open(id);
    await tab.ready();
    tab.type('a'.repeat(300));
    await vi.waitFor(() => expect(tab.messages).toContainEqual({ type: 'paused', paused: true }));
    const late = open(id);
    await vi.waitFor(() => expect(late.messages).toContainEqual({ type: 'paused', paused: true }));
    tab.type('b');
    tab.type('c');
    const save = tab.askSaved();
    await settle();
    expect(late.text()).not.toContain('b');
    expect(tab.isSaved(save)).toBe(false);

    release();
    await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true), 3_000);
    expect(tab.messages).toContainEqual({ type: 'paused', paused: false });
    await vi.waitFor(() => expect(late.text()).toBe(`${'a'.repeat(300)}bc`));
  });

  it('stores what still waits before the server stops', async () => {
    const id = await newDocument();
    const { open, stop } = await start();
    const [tab, watcher] = [open(id), open(id)];
    await Promise.all([tab.ready(), watcher.ready()]);
    tab.type('hello');
    await vi.waitFor(() => expect(watcher.text()).toBe('hello'));
    await stop();
    expect(await storedRows(id)).toHaveLength(1);
  });

  it('stops in time when the database never answers, and calls nothing saved', async () => {
    const id = await newDocument();
    const { repository } = createSlowRepository();
    const { open, stop } = await start(repository);
    const tab = open(id);
    await tab.ready();
    tab.type('hello');
    const save = tab.askSaved();
    await settle();
    await stop();
    expect(tab.isSaved(save)).toBe(false);
  });

  it('closes a connection whose edit makes the document too large', async () => {
    const id = await newDocument();
    const { open } = await start(stored, { maxDocumentBytes: 1_000 });
    const tab = open(id);
    await tab.ready();
    tab.type('a'.repeat(500));
    const save = tab.askSaved();
    await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
    tab.type('b'.repeat(600));
    await vi.waitFor(() => expect(tab.closes()).toBe(1));

    // It can still be opened and read.
    const reader = open(id);
    await reader.ready();
    expect(reader.text()).toBe('a'.repeat(500));
  });

  it('refuses to open a document it could not load, instead of showing it empty', async () => {
    const id = await newDocument();
    const load = () => Promise.reject(new Error('down'));
    const tab = (await start({ ...stored, load })).open(id);
    await vi.waitFor(() => expect(tab.refusals).toContain('unavailable'));
    expect(tab.provider.synced).toBe(false);
    expect(lines.join('')).toContain('document could not be loaded');
  });

  describe('schema versions', () => {
    const migrations: Migration[] = [
      {
        version: NEXT,
        migrate: (doc) => doc,
        migrateYDoc: (ydoc) => ydoc.getText('t').insert(0, 'v2:'),
      },
    ];
    const newer = createCollabRepository(connect(systemUrl ?? ''), { version: NEXT, migrations });
    const versionOf = async (id: string) => {
      const [row] = await tableOwner.select().from(documents).where(eq(documents.id, id));
      return row!.schemaVersion;
    };
    const setVersion = (id: string, schemaVersion: number) =>
      tableOwner.update(documents).set({ schemaVersion }).where(eq(documents.id, id));
    const errorOf = ({ status, body }: { status: number; body: unknown }) => [
      status,
      ErrorBody.parse(body).code,
    ];

    // Phase 0 gate.
    it('refuses a tab older than the document, also when it already has a token', async () => {
      const id = await newDocument();
      const { post, newToken, open } = await start();
      const { token } = await newToken(id);
      await setVersion(id, NEXT);
      expect(errorOf(await post(alice, `${id}/collab-token`, SCHEMA_VERSION))).toEqual([
        409,
        'client_outdated',
      ]);
      const tab = open(id, token);
      await vi.waitFor(() => expect(tab.refusals).toEqual(['client_outdated']));
      expect(tab.provider.synced).toBe(false);
    });

    it('asks a tab newer than the server to wait, and leaves the document alone', async () => {
      const id = await newDocument();
      const { post } = await start();
      expect(errorOf(await post(alice, `${id}/collab-token`, NEXT))).toEqual([503, 'unavailable']);
      expect(await versionOf(id)).toBe(SCHEMA_VERSION);
    });

    it('gives the stored text only to a tab of the same version', async () => {
      const id = await newDocument();
      const { readState } = await start(newer, { supported: NEXT });
      expect(await readState(id, alice, NEXT)).toEqual([409, 'not_upgraded']);
      await setVersion(id, NEXT);
      expect(await readState(id, alice, SCHEMA_VERSION)).toEqual([409, 'client_outdated']);
      expect(await readState(id, alice, NEXT)).toEqual({ text: '', encoding: null });
    });

    it('upgrades once for newer tabs, after the older ones have saved and left', async () => {
      const id = await newDocument();
      const { open } = await start(newer, { supported: NEXT });
      const old = open(id);
      await old.ready();
      old.type('hello');
      const first = old.askSaved();
      await vi.waitFor(() => expect(old.isSaved(first)).toBe(true));
      const tabs = [open(id, undefined, NEXT), open(id, undefined, NEXT)];
      // Typed while the upgrade begins. The tab hears that it must pause.
      await vi.waitFor(() => expect(old.messages).toContainEqual({ type: 'paused', paused: true }));
      await new Promise((resolve) => setTimeout(resolve, 100));
      old.type(' world');
      const save = old.askSaved();
      await vi.waitFor(() => expect(old.isSaved(save)).toBe(true));

      await vi.waitFor(
        () => expect(tabs.map((tab) => tab.text())).toEqual(Array(2).fill('v2:hello world')),
        5_000,
      );
      expect(old.closes()).toBeGreaterThan(0);
      expect(old.provider.synced).toBe(false);
      expect(old.text()).toBe('hello world');
      expect(await versionOf(id)).toBe(NEXT);
      tabs[0]!.type('!');
      await vi.waitFor(() => expect(tabs[1]!.text()).toBe('v2:hello world!'));

      const again = (await start(newer, { supported: NEXT })).open(id, undefined, NEXT);
      const last = tabs[0]!.askSaved();
      await vi.waitFor(() => expect(tabs[0]!.isSaved(last)).toBe(true));
      await again.ready();
      expect(again.text()).toContain('v2:hello world');
    }, 10_000);

    it('never leaves a copy in memory that misses the upgrade', async () => {
      const id = await newDocument();
      const writer = new Doc();
      writer.getText('t').insert(0, 'hello');
      await stored.append(id, [{ userId: alice, update: encodeStateAsUpdate(writer) }]);

      // The older tab's load reads the document before the upgrade, and ends after it.
      let upgraded!: () => void;
      const afterUpgrade = new Promise<void>((resolve) => (upgraded = resolve));
      let loads = 0;
      const repository: CollabRepository = {
        ...newer,
        load: async (documentId) => {
          const updates = await newer.load(documentId);
          if (++loads === 1) await afterUpgrade;
          return updates;
        },
        upgrade: async (...args) => {
          const update = await newer.upgrade(...args);
          upgraded();
          return update;
        },
      };
      const { open } = await start(repository, { supported: NEXT });
      const old = open(id);
      await vi.waitFor(() => expect(loads).toBe(1));
      const tab = open(id, undefined, NEXT);
      await tab.ready();
      expect(tab.text()).toBe('v2:hello');
      // It never receives the document, not even for a moment.
      await settle();
      expect(old.text()).toBe('');
    });

    it('notices that access changed while a tab waited for the upgrade', async () => {
      const id = await newDocument();
      const upgrade: CollabRepository['upgrade'] = async (...args) => {
        await server.post(alice, `${id}/trash`);
        return newer.upgrade(...args);
      };
      const server = await start({ ...newer, upgrade }, { supported: NEXT });
      const tab = server.open(id, undefined, NEXT);
      await vi.waitFor(() => expect(tab.closes()).toBeGreaterThan(0));
      expect(tab.text()).toBe('');
    });

    it('leaves the tabs of other documents alone', async () => {
      const [id, other] = [await newDocument(), await newDocument()];
      const { open, post } = await start(newer, { supported: NEXT });
      const tab = open(other);
      await tab.ready();
      await post(alice, `${id}/trash`);
      await open(id, undefined, NEXT).ready();
      expect(await versionOf(id)).toBe(NEXT);
      tab.type('still here');
      const save = tab.askSaved();
      await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
      expect(tab.closes()).toBe(0);
    });

    it('keeps the old version when the upgrade fails, and tries again', async () => {
      const id = await newDocument();
      const upgrade = vi.fn(newer.upgrade).mockRejectedValueOnce(new Error('down'));
      const { open } = await start({ ...newer, upgrade }, { supported: NEXT });
      const tab = open(id, undefined, NEXT);
      await vi.waitFor(() => expect(tab.refusals).toEqual(['unavailable']));
      expect(await versionOf(id)).toBe(SCHEMA_VERSION);
      const next = open(id, undefined, NEXT);
      await next.ready();
      expect(next.text()).toBe('v2:');
      expect(await versionOf(id)).toBe(NEXT);
    });
  });

  describe('access', () => {
    it('gives a token only to someone who can open the document', async () => {
      const id = await newDocument();
      const { post } = await start();
      const ask = async (person: string | null, documentId: string) => {
        const { status, body } = await post(person, `${documentId}/collab-token`);
        return [status, ErrorBody.parse(body).code];
      };
      expect(await ask(null, id)).toEqual([401, 'unauthorized']);
      expect(await ask(bob, id)).toEqual([403, 'no_access']);
      expect(await ask(alice, randomUUID())).toEqual([404, 'not_found']);
    });

    it('accepts a token once, and only for its document', async () => {
      const [id, other] = [await newDocument(), await newDocument()];
      const { newToken, open } = await start();
      const { token } = await newToken(id);
      await open(id, token).ready();
      const refused = [
        open(id, token),
        open(other, (await newToken(id)).token),
        open(id, 'made-up'),
        open(id, ''),
      ];
      for (const tab of refused) {
        await vi.waitFor(() => expect(tab.refusals).toEqual(['invalid_token']));
        expect(tab.provider.synced).toBe(false);
      }
    });

    it('lets a token expire after a minute and never stores it readable', async () => {
      const id = await newDocument();
      const token = await createCollabTokens(valkey).issue({
        userId: alice,
        documentId: id,
        schemaVersion: SCHEMA_VERSION,
      });
      const { createHash } = await import('node:crypto');
      const hash = createHash('sha256').update(token).digest('hex');
      expect(await valkey.exists(`collab-token:${token}`)).toBe(0);
      const seconds = await valkey.ttl(`collab-token:${hash}`);
      expect(seconds).toBeGreaterThan(50);
      expect(seconds).toBeLessThanOrEqual(60);
    });

    it('checks access again when the token is used', async () => {
      const id = await newDocument();
      const { newToken, open } = await start();
      const { token } = await newToken(id);
      await tableOwner.update(documents).set({ ownerId: bob }).where(eq(documents.id, id));
      const tab = open(id, token);
      await vi.waitFor(() => expect(tab.refusals).toEqual(['no_access']));

      const deleted = await newDocument();
      const late = await newToken(deleted);
      await tableOwner.delete(documents).where(eq(documents.id, deleted));
      const other = open(deleted, late.token);
      await vi.waitFor(() => expect(other.refusals).toEqual(['not_found']));
    });

    it('uses one live copy, however the id is written', async () => {
      const id = await newDocument();
      const { newToken, open } = await start();
      const { token, documentId } = await newToken(id.toUpperCase());
      expect(documentId).toBe(id);
      const tab = open(id.toUpperCase(), token);
      await vi.waitFor(() => expect(tab.refusals).toEqual(['invalid_token']));
    });

    it('shows a document in the trash, but takes no edits', async () => {
      const id = await newDocument();
      const { post, newToken, open } = await start();
      const before = open(id);
      await before.ready();
      before.type('hello');
      const save = before.askSaved();
      await vi.waitFor(() => expect(before.isSaved(save)).toBe(true));

      await post(alice, `${id}/trash`);
      await vi.waitFor(() => expect(before.closes()).toBe(1));

      expect((await newToken(id)).readOnly).toBe(true);
      const [tab, watcher] = [open(id), open(id)];
      await Promise.all([tab.ready(), watcher.ready()]);
      expect(tab.text()).toBe('hello');
      tab.type('!');
      const refused = tab.askSaved();
      await settle();
      expect(tab.isSaved(refused)).toBe(false);
      expect(watcher.text()).toBe('hello');
      expect(await storedRows(id)).toHaveLength(1);
    });

    it('closes a connection if access changed while it was being set up', async () => {
      const id = await newDocument();
      let loading!: () => void;
      let release!: () => void;
      const isLoading = new Promise<void>((resolve) => (loading = resolve));
      const released = new Promise<void>((resolve) => (release = resolve));
      const { post, open } = await start({
        ...stored,
        load: async (documentId) => {
          loading();
          await released;
          return stored.load(documentId);
        },
      });
      const tab = open(id);
      await isLoading;
      await post(alice, `${id}/trash`);
      release();
      await vi.waitFor(() => expect(tab.closes()).toBe(1));
    });

    it('refuses other websites and other addresses', async () => {
      const { address } = await start();
      const status = (path: string, origin?: string) =>
        new Promise((resolve) => {
          const socket = new WebSocket(`ws://${address}${path}`, { origin });
          socket.on('unexpected-response', (_req, res) => resolve(res.statusCode));
          socket.on('open', () => {
            socket.close();
            resolve('open');
          });
          socket.on('error', () => undefined);
        });
      expect(await status('/collab', ORIGIN)).toBe('open');
      expect(await status('/collab', 'https://evil.example')).toBe(403);
      expect(await status('/collab')).toBe(403);
      expect(await status('/other', ORIGIN)).toBe(404);
    });
  });

  it('survives messages that make no sense', async () => {
    const id = await newDocument();
    const { address, open } = await start();
    const socket = new BrowserSocket(`ws://${address}/collab`);
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(Uint8Array.of(255, 255, 255, 1, 2, 3));
    await new Promise((resolve) => socket.on('close', resolve));

    const tab = open(id);
    await tab.ready();
    for (const payload of ['', '{', '{"type":"save","id":"x"}', '[]']) {
      tab.provider.sendStateless(payload);
    }
    tab.type('hello');
    const save = tab.askSaved();
    await vi.waitFor(() => expect(tab.isSaved(save)).toBe(true));
  });
});
