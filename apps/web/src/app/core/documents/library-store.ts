import { inject, Injectable, signal, type WritableSignal } from '@angular/core';
import { Router } from '@angular/router';
import { ChangedDocuments, Document, DocumentList } from '@nib0/contracts';
import { ApiError, callApi } from '../api';
import { Session, type Person } from '../session';

export type Place = 'all' | 'trash';

interface List {
  items: readonly Document[];
  /** Where the next page starts, or null at the end. */
  nextCursor: string | null;
}

const PAGE = 50;
const MOST = 100;

/**
 * The person's documents (DOC-01). A list that was loaded stays in this tab's memory,
 * so coming back to it shows it at once while it is refreshed. Nothing is stored in
 * the browser, and signing out clears it.
 */
@Injectable({ providedIn: 'root' })
export class LibraryStore {
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly lists: Record<Place, WritableSignal<List | null>> = {
    all: signal(null),
    trash: signal(null),
  };
  private readonly failed = signal(false);
  /** Counts the person's own changes: an answer from before one would undo it here. */
  private changes = 0;

  /** The last attempt to load a list didn't work. */
  readonly unreachable = this.failed.asReadonly();

  /** Null until it has been loaded once. */
  list(place: Place): List | null {
    return this.lists[place]();
  }

  /** Loads the list, or refreshes it quietly. */
  async refresh(place: Place): Promise<void> {
    try {
      const before = this.session.person();
      const session = this.session.load().then((person) => {
        // Someone else signed in, in another tab. Clearing also asks for the list again.
        if (before && before.email !== person?.email) this.clear();
        return person;
      });

      let person: Person | null;
      let changes: number;
      let answer: List;
      do {
        changes = this.changes;
        const shown = this.lists[place]()?.items.length ?? 0;
        // Both at once: each takes a trip to the server.
        [person, answer] = await Promise.all([
          session,
          this.fetch(place, Math.min(Math.max(PAGE, shown), MOST)),
        ]);
        if (!person) return this.signIn();
      } while (changes !== this.changes);
      this.lists[place].set(answer);
      this.failed.set(false);
    } catch (error) {
      this.loadFailed(error);
    }
  }

  async loadMore(place: Place): Promise<void> {
    const cursor = this.lists[place]()?.nextCursor;
    if (!cursor) return;
    try {
      const page = await this.fetch(place, PAGE, cursor);
      this.lists[place].update((list) => {
        // Refreshed in the meantime, so this page may not follow it.
        if (list?.nextCursor !== cursor) return list;
        const known = new Set(list.items.map(({ id }) => id));
        return {
          items: [...list.items, ...page.items.filter(({ id }) => !known.has(id))],
          nextCursor: page.nextCursor,
        };
      });
      this.failed.set(false);
    } catch (error) {
      this.loadFailed(error);
    }
  }

  /** A document from the lists loaded so far. */
  find(id: string): Document | undefined {
    return [this.lists.all(), this.lists.trash()]
      .flatMap((list) => list?.items ?? [])
      .find((document) => document.id === id);
  }

  async load(id: string): Promise<Document> {
    return Document.parse(await callApi('GET', `/v1/documents/${encodeURIComponent(id)}`));
  }

  create(): Promise<Document> {
    return this.change('POST', '', {});
  }

  rename(id: string, title: string): Promise<Document> {
    return this.change('PATCH', `/${id}`, { title });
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
    this.lists.trash.update(
      (list) => list && { ...list, items: list.items.filter((item) => item.id !== id) },
    );
    return isDeleted;
  }

  clear(): void {
    this.changes++;
    for (const list of Object.values(this.lists)) list.set(null);
    this.failed.set(false);
  }

  /** Shows the server's answer in both lists right away. */
  private async change(method: 'POST' | 'PATCH', path: string, body: object): Promise<Document> {
    const document = Document.parse(await callApi(method, `/v1/documents${path}`, body));
    this.changes++;
    for (const place of ['all', 'trash'] as const) {
      this.lists[place].update((list) => {
        if (!list) return list;
        const others = list.items.filter(({ id }) => id !== document.id);
        const belongs = (document.deletedAt !== null) === (place === 'trash');
        const items = belongs
          ? [...others, document].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          : others;
        return { ...list, items };
      });
    }
    return document;
  }

  private async fetch(place: Place, limit: number, cursor?: string): Promise<List> {
    const query = new URLSearchParams({ trashed: String(place === 'trash'), limit: String(limit) });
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
