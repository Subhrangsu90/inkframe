import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Document, Folder } from '@nib0/contracts';
import { LibraryStore } from './library-store';

const newDocument = (title: string, minute: number): Document => ({
  id: crypto.randomUUID(),
  title,
  folderId: null,
  schemaVersion: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: `2026-01-01T00:${String(minute).padStart(2, '0')}:00.000Z`,
  deletedAt: null,
});

describe('LibraryStore', () => {
  let email: string;
  let sessionAnswers: Promise<void> | undefined;
  let folders: Folder[];
  let answers: (() => object | Promise<object>)[];
  let store: LibraryStore;
  const titles = () => store.list('all')?.items.map(({ title }) => title);
  const page = (...items: Document[]) => ({ items, nextCursor: null });

  beforeEach(() => {
    email = 'asha@example.test';
    answers = [];
    folders = [];
    sessionAnswers = undefined;
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
      if (path === '/api/auth/get-session') {
        await sessionAnswers;
        return Response.json(email ? { user: { name: 'A', email } } : null);
      }
      if (path === '/v1/folders' && !init?.body) return Response.json({ items: folders });
      return Response.json(await answers.shift()!());
    });
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(LibraryStore);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the list when a refresh fails, and says so', async () => {
    answers = [
      () => page(newDocument('Letter', 1)),
      () => {
        throw new TypeError('Failed to fetch');
      },
    ];
    await store.refresh('all');
    await store.refresh('all');
    expect(titles()).toEqual(['Letter']);
    expect(store.unreachable()).toBe(true);
  });

  it('asks again when a change overtook the refresh', async () => {
    const old = newDocument('Old', 1);
    const renamed = { ...old, title: 'New', updatedAt: '2026-01-01T00:09:00.000Z' };
    let answerLate = (_: object) => undefined as void;
    answers = [
      () => page(old),
      () => new Promise<object>((resolve) => (answerLate = resolve)),
      () => renamed,
      () => page(renamed),
    ];
    await store.refresh('all');
    const refreshing = store.refresh('all');
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    await store.rename(old.id, 'New');
    expect(titles()).toEqual(['New']);
    answerLate(page(old));
    await refreshing;
    expect(titles()).toEqual(['New']);
    expect(answers).toHaveLength(0);
  });

  it('loads the documents of a folder once at a time, for the sidebar', async () => {
    const letter = { ...newDocument('Letter', 1), folderId: crypto.randomUUID() };
    answers = [() => page(letter)];
    await Promise.all([store.refreshFolder(letter.folderId), store.refreshFolder(letter.folderId)]);
    expect(store.list(letter.folderId)?.items).toEqual([letter]);
    expect(store.list('all')).toBeNull();

    answers = [
      () => {
        throw new TypeError('Failed to fetch');
      },
      () => page(),
    ];
    await store.refreshFolder(letter.folderId);
    expect(store.unreachable()).toBe(true);
    expect(store.list(letter.folderId)?.items).toEqual([letter]);
    await store.refreshFolder(letter.folderId);
    expect(store.list(letter.folderId)?.items).toEqual([]);
  });

  it('shows a copy at the top, and forgets what was deleted for good', async () => {
    const letter = newDocument('Letter', 1);
    const deleted = { ...newDocument('Old', 2), deletedAt: '2026-01-02T00:00:00.000Z' };
    answers = [
      () => page(letter),
      () => page(deleted),
      () => newDocument('Copy of Letter', 3),
      () => ({ ids: [deleted.id] }),
    ];
    await store.refresh('all');
    await store.refresh('trash');
    await store.duplicate(letter.id);
    expect(titles()).toEqual(['Copy of Letter', 'Letter']);
    expect(await store.deleteForGood(deleted.id)).toBe(true);
    expect(store.list('trash')?.items).toEqual([]);
    // Someone restored it in another tab.
    answers = [() => ({ ids: [] })];
    expect(await store.deleteForGood(letter.id)).toBe(false);
    expect(titles()).toEqual(['Copy of Letter', 'Letter']);
  });

  it('moves a document between the lists it has loaded', async () => {
    const [first, second] = [newDocument('First', 1), newDocument('Second', 2)];
    answers = [
      () => page(second, first),
      () => page(),
      () => ({ ...second, deletedAt: '2026-01-02T00:00:00.000Z' }),
      () => second,
    ];
    await store.refresh('all');
    await store.refresh('trash');
    await store.trash(second.id);
    expect(titles()).toEqual(['First']);
    expect(store.list('trash')?.items).toHaveLength(1);
    await store.restore(second.id);
    expect(titles()).toEqual(['Second', 'First']);
    expect(store.list('trash')?.items).toHaveLength(0);
  });

  it('moves a document between folders, and knows it everywhere', async () => {
    const [clients, other] = [crypto.randomUUID(), crypto.randomUUID()];
    const letter = { ...newDocument('Letter', 1), folderId: clients };
    folders = [
      { id: other, name: 'Other', parentId: null },
      { id: clients, name: 'Clients', parentId: null },
    ];
    answers = [() => page(letter), () => page(letter), () => page()];
    await store.refresh('all');
    await store.refresh(clients);
    await store.refresh(other);
    expect(store.folders()?.map(({ name }) => name)).toEqual(['Clients', 'Other']);

    answers = [() => ({ ...letter, folderId: other })];
    await store.move(letter.id, other);
    expect(store.list(clients)?.items).toEqual([]);
    expect(store.list(other)?.items).toHaveLength(1);
    expect(store.list('all')?.items[0]?.folderId).toBe(other);
  });

  it('forgets a deleted folder, those inside it and their documents', async () => {
    const [clients, inside, other] = [
      crypto.randomUUID(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ];
    const letter = { ...newDocument('Letter', 1), folderId: inside };
    folders = [
      { id: clients, name: 'Clients', parentId: null },
      { id: inside, name: 'Inside', parentId: clients },
      { id: other, name: 'Other', parentId: null },
    ];
    answers = [() => page(newDocument('Note', 2), letter), () => page(letter), () => page()];
    await store.refresh('all');
    await store.refresh(inside);
    await store.refresh('trash');
    answers = [() => ({ ids: [letter.id] })];
    expect(await store.deleteFolder(clients)).toBe(1);
    expect(store.folders()?.map(({ name }) => name)).toEqual(['Other']);
    expect(titles()).toEqual(['Note']);
    expect(store.list(inside)).toBeNull();
    // Not what was in it before, which would be wrong now.
    expect(store.list('trash')).toBeNull();
  });

  it("doesn't ask the server for a folder whose address is no id", async () => {
    await store.refresh('typo');
    expect(store.list('typo')?.items).toEqual([]);
    expect(store.unreachable()).toBe(false);
  });

  it("never shows one person's list to the next", async () => {
    let shownMeanwhile: unknown;
    answers = [
      () => page(newDocument('Private', 1)),
      // Asked for before it is known who is signed in now, so it isn't used.
      () => page(newDocument('Private', 1)),
      () => {
        shownMeanwhile = store.list('all');
        return page();
      },
    ];
    await store.refresh('all');
    email = 'ravi@example.test';
    await store.refresh('all');
    expect(shownMeanwhile).toBeNull();
    expect(titles()).toEqual([]);
    expect(answers).toHaveLength(0);
  });

  it('asks for the list without waiting for the session, but shows it only after', async () => {
    let answerSession = () => undefined as void;
    sessionAnswers = new Promise((resolve) => (answerSession = resolve));
    answers = [() => page(newDocument('Letter', 1))];
    const refreshing = store.refresh('all');
    await vi.waitFor(() => expect(answers).toHaveLength(0));
    expect(store.list('all')).toBeNull();
    answerSession();
    await refreshing;
    expect(titles()).toEqual(['Letter']);
  });

  it('shows nothing when the session has ended', async () => {
    email = '';
    answers = [() => page(newDocument('Private', 1))];
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await store.refresh('all');
    expect(store.list('all')).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/signin'], expect.anything());
  });
});
