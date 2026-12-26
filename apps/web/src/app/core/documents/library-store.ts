import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ChangedDocuments, Document, DocumentList, Folder, FolderList } from '@nib0/contracts';
import { ApiError, callApi } from '../api';
import { Session } from '../session';
import { inOrder, withInside } from './folder-tree';

/** Or the id of a folder. */
export type Place = 'all' | 'trash' | (string & {});

interface List {
  items: readonly Document[];
  /** Where the next page starts, or null at the end. */
  nextCursor: string | null;
}

const PAGE = 50;
const MOST = 100;

/**
 * The person's documents and folders (DOC-01, DOC-09). A list that was loaded stays in this
 * tab's memory, so coming back to it shows it at once while it is refreshed. Nothing is
 * stored in the browser, and signing out clears it.
 */
@Injectable({ providedIn: 'root' })
export class LibraryStore {
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly lists = signal<Readonly<Partial<Record<Place, List>>>>({});
  private readonly allFolders = signal<readonly Folder[] | null>(null);
  private readonly failed = signal(false);
  /** Counts the person's own changes: an answer from before one would undo it here. */
  private changes = 0;
  /** The folders whose documents are on their way. */
  private readonly loading = new Set<string>();

  /** The last attempt to load a list didn't work. */
  readonly unreachable = this.failed.asReadonly();

  /** All of them, by name. Null until they have been loaded once. */
  readonly folders = this.allFolders.asReadonly();

  /** Null until it has been loaded once. */
  list(place: Place): List | null {
    return this.lists()[place] ?? null;
  }

  /** Loads the list and the folders, or refreshes them quietly. */
  async refresh(place: Place): Promise<void> {
    try {
      const before = this.session.person();
      const session = this.session.load().then((person) => {
        // Someone else signed in, in another tab. Clearing also asks for the list again.
        if (before && before.email !== person?.email) this.clear();
        return person;
      });

      // All at once: each takes a trip to the server.
      const [person, answer, folders] = await this.settled(() =>
        Promise.all([session, this.fetchShown(place), this.fetchFolders()]),
      );
      if (!person) return this.signIn();
      this.set(place, answer);
      this.allFolders.set(folders);
      this.failed.set(false);
    } catch (error) {
      this.loadFailed(error);
    }
  }

  /** Loads or refreshes only the documents of a folder, for the sidebar. */
  async refreshFolder(id: string): Promise<void> {
    if (this.loading.has(id)) return;
    this.loading.add(id);
    try {
      this.set(id, await this.settled(() => this.fetchShown(id)));
    } catch (error) {
      this.loadFailed(error);
    } finally {
      this.loading.delete(id);
    }
  }

  async loadMore(place: Place): Promise<void> {
    const cursor = this.list(place)?.nextCursor;
    if (!cursor) return;
    try {
      const page = await this.fetch(place, PAGE, cursor);
      const list = this.list(place);
      // Otherwise it was refreshed in the meantime, so this page may not follow it.
      if (list?.nextCursor === cursor) {
        const known = new Set(list.items.map(({ id }) => id));
        this.set(place, {
          items: [...list.items, ...page.items.filter(({ id }) => !known.has(id))],
          nextCursor: page.nextCursor,
        });
      }
      this.failed.set(false);
    } catch (error) {
      this.loadFailed(error);
    }
  }

  /** A document from the lists loaded so far. */
  find(id: string): Document | undefined {
    return Object.values(this.lists())
      .flatMap((list) => list?.items ?? [])
      .find((document) => document.id === id);
  }

  async load(id: string): Promise<Document> {
    return Document.parse(await callApi('GET', `/v1/documents/${encodeURIComponent(id)}`));
  }

  /** In a folder, or in none. */
  create(folderId: string | null = null): Promise<Document> {
    return this.change('POST', '', { folderId });
  }

  rename(id: string, title: string): Promise<Document> {
    return this.change('PATCH', `/${id}`, { title });
  }

  /** Null moves it out of its folder. */
  move(id: string, folderId: string | null): Promise<Document> {
    return this.change('PATCH', `/${id}`, { folderId });
  }

  trash(id: string): Promise<Document> {
    return this.change('POST', `/${id}/trash`, {});
  }

  restore(id: string): Promise<Document> {
    return this.change('POST', `/${id}/restore`, {});
  }

  /** A new document with the same content, at the top of the list. */
  duplicate(id: string): Promise<Document> {
    return this.change('POST', `/${id}/duplicate`, {});
  }

  /** False when it is no longer in the trash, so it was left alone. */
  async deleteForGood(id: string): Promise<boolean> {
    const answer = await callApi('POST', '/v1/documents/delete', { ids: [id] });
    const isDeleted = ChangedDocuments.parse(answer).ids.includes(id);
    this.changes++;
    const list = this.list('trash');
    if (list) this.set('trash', { ...list, items: list.items.filter((item) => item.id !== id) });
    return isDeleted;
  }

  createFolder(name: string, parentId: string | null): Promise<Folder> {
    return this.changeFolder('POST', '', { name, parentId });
  }

  renameFolder(id: string, name: string): Promise<Folder> {
    return this.changeFolder('PATCH', `/${id}`, { name });
  }

  moveFolder(id: string, parentId: string | null): Promise<Folder> {
    return this.changeFolder('PATCH', `/${id}`, { parentId });
  }

  /** With the folders inside it. Answers how many documents went to the trash. */
  async deleteFolder(id: string): Promise<number> {
    const { ids } = ChangedDocuments.parse(await callApi('DELETE', `/v1/folders/${id}`));
    this.changes++;
    const gone = withInside(this.allFolders() ?? [], id);
    this.allFolders.update((all) => all && all.filter((folder) => !gone.has(folder.id)));
    // The others are asked for again: what is in the trash has changed too.
    const all = this.list('all');
    const trashed = new Set(ids);
    this.lists.set(
      all ? { all: { ...all, items: all.items.filter((item) => !trashed.has(item.id)) } } : {},
    );
    return ids.length;
  }

  clear(): void {
    this.changes++;
    this.lists.set({});
    this.allFolders.set(null);
    this.failed.set(false);
  }

  private set(place: Place, list: List): void {
    this.lists.update((lists) => ({ ...lists, [place]: list }));
  }

  /** Shows the server's answer in every list right away. */
  private async change(method: 'POST' | 'PATCH', path: string, body: object): Promise<Document> {
    const document = Document.parse(await callApi(method, `/v1/documents${path}`, body));
    this.changes++;
    const places: Place[] = document.deletedAt ? ['trash'] : ['all', document.folderId ?? 'all'];
    for (const [place, list] of Object.entries(this.lists())) {
      if (!list) continue;
      const others = list.items.filter(({ id }) => id !== document.id);
      const items = places.includes(place)
        ? [...others, document].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        : others;
      this.set(place, { ...list, items });
    }
    return document;
  }

  private async changeFolder(
    method: 'POST' | 'PATCH',
    path: string,
    body: object,
  ): Promise<Folder> {
    const folder = Folder.parse(await callApi(method, `/v1/folders${path}`, body));
    this.changes++;
    this.allFolders.update(
      (all) => all && inOrder([...all.filter(({ id }) => id !== folder.id), folder]),
    );
    return folder;
  }

  /** Asks again if the person changed something in the meantime. */
  private async settled<T>(load: () => Promise<T>): Promise<T> {
    const { changes } = this;
    const answer = await load();
    return changes === this.changes ? answer : this.settled(load);
  }

  /** As many as are shown already, so that a refresh doesn't shorten the list. */
  private fetchShown(place: Place): Promise<List> {
    const shown = this.list(place)?.items.length ?? 0;
    return this.fetch(place, Math.min(Math.max(PAGE, shown), MOST));
  }

  private async fetchFolders(): Promise<Folder[]> {
    return inOrder(FolderList.parse(await callApi('GET', '/v1/folders')).items);
  }

  private async fetch(place: Place, limit: number, cursor?: string): Promise<List> {
    const folderId = place === 'all' || place === 'trash' ? null : place;
    // Not an id, so the address was mistyped. The page says that there is no such folder.
    if (folderId && !/^[\da-f-]{36}$/i.test(folderId)) return { items: [], nextCursor: null };
    const query = new URLSearchParams({ trashed: String(place === 'trash'), limit: String(limit) });
    if (folderId) query.set('folderId', folderId);
    if (cursor) query.set('cursor', cursor);
    return DocumentList.parse(await callApi('GET', `/v1/documents?${query}`));
  }

  private loadFailed(error: unknown): void {
    if (error instanceof ApiError && error.status === 401) this.signIn();
    else this.failed.set(true);
  }

  private signIn(): void {
    this.clear();
    void this.router.navigate(['/signin'], {
      queryParams: { next: this.router.url },
      replaceUrl: true,
    });
  }
}
