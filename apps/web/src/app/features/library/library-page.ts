import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import type { Document } from '@inkframe/contracts';
import { ApiError } from '../../core/api';
import { Session } from '../../core/session';
import { UNREACHABLE } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { ToastList, Toasts } from '../../shared/ui/toasts';
import { DocumentItem, type View } from './document-item';
import { LibraryStore, type Place } from './library-store';
import { RENAME_TITLE_ID, RenameDialog } from './rename-dialog';

const nameOf = (document: Document) => document.title || 'Untitled document';

/** For as long as the tab is open. It moves to the person's settings with those (Phase 2). */
const view = signal<View>('grid');

/** `/docs` and `/docs/trash` */
@Component({
  selector: 'if-library-page',
  imports: [
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DocumentItem,
    Icon,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    ToastList,
  ],
  template: `
    <header
      class="flex h-(--if-size-titlebar) items-center gap-2 border-b border-line bg-panel px-3 max-md:h-12 max-md:px-1"
    >
      <button
        type="button"
        class="icon-button md:hidden"
        aria-label="Open menu"
        title="Open menu"
        (click)="openDrawer(places)"
      >
        <if-icon name="menu" />
      </button>
      <span class="ui-title">Inkframe</span>
      <button
        type="button"
        class="ml-auto flex size-8 cursor-pointer items-center justify-center rounded-full max-md:size-11 pointer-coarse:size-11"
        [attr.aria-label]="'Account, ' + (session.person()?.name ?? '')"
        [cdkMenuTriggerFor]="account"
      >
        <span
          class="ui-caption flex size-7 items-center justify-center rounded-full bg-(--if-person-1) font-semibold text-(--if-on-person)"
          >{{ initials() }}</span
        >
      </button>
    </header>

    <div class="flex min-h-0 flex-1">
      <aside
        class="w-(--if-size-outline) shrink-0 border-r border-line bg-panel px-3 py-4 max-md:hidden"
      >
        <button
          type="button"
          ifButton
          look="main"
          class="mb-3 w-full"
          [busy]="creating()"
          (click)="create()"
        >
          <if-icon name="plus" />New document
        </button>
        <ng-container [ngTemplateOutlet]="places" />
      </aside>

      <main class="min-w-0 flex-1 overflow-y-auto pb-24 md:px-8 md:py-6">
        @if (message() || store.unreachable()) {
          <div
            class="mb-4 flex items-center gap-2 bg-warning-soft px-3 py-2 md:rounded-surface"
            role="alert"
          >
            <if-icon name="alert" class="text-warning" />
            <p class="flex-1">{{ message() || unreachable }}</p>
            @if (!message()) {
              <button type="button" ifButton (click)="refresh()">Try again</button>
            }
          </div>
        }

        <div class="flex items-center justify-between max-md:p-3 md:mb-3">
          <h1 #title class="ui-title outline-none" tabindex="-1">{{ heading() }}</h1>
          <div
            class="flex gap-0.5 rounded-control border border-control p-0.5 max-md:hidden"
            role="group"
            aria-label="View"
          >
            @for (option of views; track option.view) {
              <button
                type="button"
                class="flex h-6.5 min-w-7 cursor-pointer items-center justify-center rounded-[2px] hover:bg-hover aria-pressed:bg-accent-soft aria-pressed:text-accent-text"
                [attr.aria-label]="option.label"
                [title]="option.label"
                [attr.aria-pressed]="view() === option.view"
                (click)="view.set(option.view)"
              >
                <if-icon [name]="option.view" />
              </button>
            }
          </div>
        </div>

        @if (list(); as list) {
          <!-- role: Safari doesn't announce a list without bullets. -->
          <ul role="list" [class]="view() === 'grid' ? grid : ''">
            @for (document of list.items; track document.id) {
              <li
                ifDocumentItem
                [document]="document"
                [view]="view()"
                [canOpen]="!store.unreachable()"
                (rename)="rename(document)"
                (trash)="trash(document)"
                (restore)="restore(document)"
              ></li>
            } @empty {
              <li class="col-span-full grid justify-items-center gap-2 p-8 text-center">
                <if-icon class="text-muted" [name]="place() === 'trash' ? 'trash' : 'document'" />
                @if (place() === 'trash') {
                  <p class="ui-strong">The trash is empty</p>
                  <p class="text-muted">Documents you move to the trash appear here.</p>
                } @else {
                  <p class="ui-strong">No documents yet</p>
                  <p class="text-muted">Documents you create appear here.</p>
                  <button type="button" ifButton [busy]="creating()" (click)="create()">
                    Create a document
                  </button>
                }
              </li>
            }
          </ul>
          @if (list.nextCursor) {
            <p class="mt-4 text-center">
              <button type="button" ifButton [busy]="loadingMore()" (click)="loadMore()">
                Show more
              </button>
            </p>
          }
        } @else if (!store.unreachable()) {
          <p class="sr-only">Loading your documents…</p>
          <div aria-hidden="true" [class]="view() === 'grid' ? grid : ''">
            @for (index of [1, 2, 3, 4, 5, 6]; track index) {
              <div
                class="skeleton h-14 max-md:mx-4 max-md:mb-2"
                [class]="view() === 'grid' ? 'md:h-47' : 'md:mb-1 md:h-10'"
              ></div>
            }
          </div>
        }
      </main>
    </div>

    <button
      type="button"
      ifButton
      look="main"
      class="fixed right-4 bottom-4 z-(--if-layer-bar) shadow-menu md:hidden"
      [busy]="creating()"
      (click)="create()"
    >
      <if-icon name="plus" />New
    </button>
    <if-toasts class="max-md:bottom-20" />

    <ng-template #places>
      <nav aria-label="Documents" class="grid gap-0.5">
        <a
          class="nav-item"
          routerLink="/docs"
          [routerLinkActiveOptions]="{ exact: true }"
          routerLinkActive
          ariaCurrentWhenActive="page"
          (click)="closeDrawer()"
        >
          <if-icon name="document" />All documents
        </a>
        <a
          class="nav-item"
          routerLink="/docs/trash"
          routerLinkActive
          ariaCurrentWhenActive="page"
          (click)="closeDrawer()"
        >
          <if-icon name="trash" />Trash
        </a>
      </nav>
    </ng-template>

    <ng-template #account>
      <div class="menu" cdkMenu>
        <p class="ui-caption truncate p-2 text-muted">{{ session.person()?.email }}</p>
        <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="signOut()">
          Sign out
        </button>
      </div>
    </ng-template>
  `,
  host: {
    class: 'flex h-dvh flex-col bg-page',
    '(window:online)': 'refresh()',
  },
})
export class LibraryPage {
  /** From the route. */
  readonly place = input.required<Place>();

  protected readonly store = inject(LibraryStore);
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly dialog = inject(Dialog);
  private readonly toasts = inject(Toasts);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  protected readonly grid = 'md:grid md:grid-cols-[repeat(auto-fill,minmax(212px,1fr))] md:gap-4';
  protected readonly unreachable =
    "Your documents can't be reached, so they can't be opened now. Check your connection.";
  protected readonly views = [
    { view: 'grid', label: 'Grid' },
    { view: 'list', label: 'List' },
  ] as const;
  protected readonly view = view;
  protected readonly creating = signal(false);
  protected readonly loadingMore = signal(false);
  /** Why the last action didn't work. */
  protected readonly message = signal('');

  protected readonly heading = computed(() =>
    this.place() === 'trash' ? 'Trash' : 'All documents',
  );
  protected readonly list = computed(() => this.store.list(this.place()));
  protected readonly initials = computed(() =>
    (this.session.person()?.name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => [...word][0]?.toUpperCase())
      .filter((_, index, all) => index === 0 || index === all.length - 1)
      .join(''),
  );

  constructor() {
    afterNextRender(() => this.refresh());
  }

  protected refresh(): void {
    void this.store.refresh(this.place());
  }

  protected async loadMore(): Promise<void> {
    this.loadingMore.set(true);
    await this.store.loadMore(this.place());
    this.loadingMore.set(false);
  }

  protected async create(): Promise<void> {
    if (this.creating()) return;
    this.creating.set(true);
    await this.run(async () => {
      const { id } = await this.store.create();
      await this.router.navigate(['/doc', id]);
    });
    this.creating.set(false);
  }

  protected rename(document: Document): void {
    this.dialog.open(RenameDialog, {
      data: document,
      ariaLabelledBy: RENAME_TITLE_ID,
      panelClass: 'dialog',
      backdropClass: 'backdrop',
    });
  }

  protected trash(document: Document): Promise<void> {
    return this.run(async () => {
      await this.store.trash(document.id);
      this.toasts.show(`Moved “${nameOf(document)}” to the trash`, () => {
        void this.run(async () => void (await this.store.restore(document.id)));
      });
      this.focusTitle();
    });
  }

  protected restore(document: Document): Promise<void> {
    return this.run(async () => {
      await this.store.restore(document.id);
      this.toasts.show(`Restored “${nameOf(document)}”`);
      this.focusTitle();
    });
  }

  protected signOut(): Promise<void> {
    return this.run(async () => {
      await this.session.signOut();
      this.store.clear();
      await this.router.navigate(['/signin']);
    });
  }

  protected openDrawer(content: TemplateRef<unknown>): void {
    this.dialog.open(content, {
      ariaLabel: 'Menu',
      panelClass: 'drawer',
      backdropClass: 'backdrop',
    });
  }

  protected closeDrawer(): void {
    this.dialog.closeAll();
  }

  /** The document the focus was on has left the list. */
  private focusTitle(): void {
    this.title().nativeElement.focus();
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.message.set('');
    try {
      await work();
    } catch (error) {
      this.message.set(
        error instanceof ApiError
          ? "That didn't work, and nothing was changed. Reload the page, then try again."
          : UNREACHABLE,
      );
    }
  }
}
