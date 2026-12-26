import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  signal,
  type TemplateRef,
  type Type,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import type { Document, Folder } from '@nib0/contracts';
import { nameOf } from '../../core/documents/document-name';
import { withInside } from '../../core/documents/folder-tree';
import { LibraryStore, type Place } from '../../core/documents/library-store';
import { Session } from '../../core/session';
import { notRenamed, reasonOf } from '../../shared/forms';
import { Banner } from '../../shared/ui/banner';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { ToastList, Toasts } from '../../shared/ui/toasts';
import { DeleteDialog, type Deletion } from './delete-dialog';
import { DIALOG_TITLE_ID, type Movable } from './dialogs';
import { DocumentItem, moreId, type View } from './document-item';
import { FolderTree } from './folder-tree';
import { MoveDialog } from './move-dialog';
import { NameDialog, type Naming } from './name-dialog';

/** For as long as the tab is open. It moves to the person's settings with those (Phase 2). */
const view = signal<View>('grid');

const MORE_FOLDER = 'more-folder';

/** `/docs`, `/docs/trash` and `/docs/folder/:id` */
@Component({
  selector: 'app-library-page',
  imports: [
    Banner,
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DocumentItem,
    FolderTree,
    Icon,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    ToastList,
  ],
  template: `
    <header
      class="flex h-(--nib-size-titlebar) items-center gap-2 border-b border-line bg-panel px-3 max-md:h-12 max-md:px-1"
    >
      <button
        type="button"
        class="icon-button md:hidden"
        aria-label="Open menu"
        title="Open menu"
        (click)="openDrawer(places)"
      >
        <app-icon name="menu" />
      </button>
      <span class="ui-title">nib0</span>
      <button
        type="button"
        class="ml-auto flex size-8 cursor-pointer items-center justify-center rounded-full max-md:size-11 pointer-coarse:size-11"
        [attr.aria-label]="'Account, ' + (session.person()?.name ?? '')"
        [cdkMenuTriggerFor]="account"
      >
        <span
          class="ui-caption flex size-7 items-center justify-center rounded-full bg-(--nib-person-1) font-semibold text-(--nib-on-person)"
          >{{ initials() }}</span
        >
      </button>
    </header>

    <div class="flex min-h-0 flex-1">
      <aside
        class="w-(--nib-size-outline) shrink-0 overflow-y-auto border-r border-line bg-panel px-3 py-4 max-md:hidden"
      >
        <button
          type="button"
          appButton
          look="main"
          class="mb-3 w-full"
          [busy]="creating()"
          (click)="create()"
        >
          <app-icon name="plus" />New document
        </button>
        <ng-container [ngTemplateOutlet]="places" />
      </aside>

      <main class="min-w-0 flex-1 overflow-y-auto pb-24 md:px-8 md:py-6">
        @if (message() || (store.unreachable() && !missing())) {
          <app-banner class="mb-4" role="alert">
            {{ message() || unreachable }}
            @if (!message()) {
              <button type="button" appButton (click)="refresh()">Try again</button>
            }
          </app-banner>
        }

        <div class="flex items-center max-md:p-3 md:mb-3">
          <h1 #title class="ui-title min-w-0 truncate outline-none" tabindex="-1">
            {{ heading() }}
          </h1>
          @if (folder(); as folder) {
            <button
              type="button"
              class="icon-button ml-1 max-md:-my-2"
              [id]="moreFolder"
              [attr.aria-label]="'More for ' + folder.name"
              [title]="'More for ' + folder.name"
              [cdkMenuTriggerFor]="folderMenu"
            >
              <app-icon name="more" />
            </button>
          }
          <div
            class="ml-auto flex shrink-0 gap-0.5 rounded-control border border-control p-0.5 max-md:hidden"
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
                <app-icon [name]="option.view" />
              </button>
            }
          </div>
        </div>

        @if (missing()) {
          <div class="grid justify-items-center gap-2 p-8 text-center">
            <app-icon class="text-muted" name="folder" />
            <p class="ui-strong">This folder doesn't exist</p>
            <p class="text-muted">If it was deleted, its documents are in the trash.</p>
            <a class="link" routerLink="/docs">Go to all documents</a>
          </div>
        } @else if (list(); as list) {
          <!-- role: Safari doesn't announce a list without bullets. -->
          <ul role="list" [class]="view() === 'grid' ? grid : ''">
            @for (document of list.items; track document.id) {
              <li
                appDocumentItem
                [document]="document"
                [view]="view()"
                [canOpen]="!store.unreachable()"
                (rename)="rename(document)"
                [canMove]="!!store.folders()?.length"
                (duplicate)="duplicate(document)"
                (move)="openMove(ofDocument(document), moreId(document))"
                (dragstart)="grab($event, ofDocument(document))"
                (dragend)="dragged.set(null)"
                (trash)="trash(document)"
                (restore)="restore(document)"
                (deleteForGood)="deleteForGood(document)"
              ></li>
            } @empty {
              <li class="col-span-full grid justify-items-center gap-2 p-8 text-center">
                <app-icon
                  class="text-muted"
                  [name]="place() === 'trash' ? 'trash' : folder() ? 'folder' : 'document'"
                />
                @if (place() === 'trash') {
                  <p class="ui-strong">The trash is empty</p>
                  <p class="text-muted">Documents you move to the trash appear here.</p>
                } @else {
                  @if (folder()) {
                    <p class="ui-strong">No documents in this folder</p>
                    <p class="text-muted">Documents you create here or move here appear here.</p>
                  } @else {
                    <p class="ui-strong">No documents yet</p>
                    <p class="text-muted">Documents you create appear here.</p>
                  }
                  <button type="button" appButton [busy]="creating()" (click)="create()">
                    Create a document
                  </button>
                }
              </li>
            }
          </ul>
          @if (list.nextCursor) {
            <p class="mt-4 text-center">
              <button type="button" appButton [busy]="loadingMore()" (click)="loadMore()">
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
      appButton
      look="main"
      class="fixed right-4 bottom-4 z-(--nib-layer-bar) shadow-menu md:hidden"
      [busy]="creating()"
      (click)="create()"
    >
      <app-icon name="plus" />New
    </button>
    <app-toasts class="max-md:bottom-20" />

    <ng-template #places>
      <nav aria-label="Documents" class="grid grid-cols-1 gap-0.5">
        <a
          class="nav-item"
          routerLink="/docs"
          [routerLinkActiveOptions]="{ exact: true }"
          routerLinkActive
          ariaCurrentWhenActive="page"
          (click)="closeDrawer()"
        >
          <app-icon name="document" />All documents
        </a>
        <a
          class="nav-item"
          routerLink="/docs/trash"
          routerLinkActive
          ariaCurrentWhenActive="page"
          (click)="closeDrawer()"
        >
          <app-icon name="trash" />Trash
        </a>
        <div class="mt-3 flex items-center justify-between pl-2">
          <p class="ui-caption font-semibold text-muted">Folders</p>
          <button
            type="button"
            class="icon-button"
            aria-label="New folder"
            title="New folder"
            (click)="closeDrawer(); newFolder(null)"
          >
            <app-icon name="folder-plus" />
          </button>
        </div>
        @if (store.folders(); as folders) {
          <app-folder-tree
            [folders]="folders"
            [current]="place()"
            [dragged]="dragged"
            [canOpen]="!store.unreachable()"
            (opened)="closeDrawer()"
            (grabbed)="grab($event.event, ofFolder($event.folder))"
            (grabbedDocument)="grab($event.event, ofDocument($event.document))"
            (dragend)="dragged.set(null)"
            (dropped)="drop($event)"
          />
        }
      </nav>
    </ng-template>

    <ng-template #folderMenu>
      <div class="menu" cdkMenu>
        @if (folder(); as folder) {
          <button
            type="button"
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="newFolder(folder)"
          >
            <app-icon name="folder-plus" />New folder inside
          </button>
          <button
            type="button"
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="renameFolder(folder)"
          >
            <app-icon name="pencil" />Rename
          </button>
          @if (canMoveFolder()) {
            <button
              type="button"
              class="menu-item"
              cdkMenuItem
              (cdkMenuItemTriggered)="openMove(ofFolder(folder), moreFolder)"
            >
              <app-icon name="folder-input" />Move to folder
            </button>
          }
          <div class="my-1 h-px bg-line" role="separator"></div>
          <button
            type="button"
            class="menu-item text-danger"
            cdkMenuItem
            (cdkMenuItemTriggered)="deleteFolder(folder)"
          >
            <app-icon name="trash" />Delete folder
          </button>
        }
      </div>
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
  /** From the route. The id of a folder, if it isn't one of the others. */
  readonly place = input.required<Place>();

  protected readonly store = inject(LibraryStore);
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly environment = inject(EnvironmentInjector);
  private readonly tab = inject(Title);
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
  protected readonly moreId = moreId;
  protected readonly moreFolder = MORE_FOLDER;
  protected readonly creating = signal(false);
  protected readonly loadingMore = signal(false);
  /** Why the last action didn't work. */
  protected readonly message = signal('');
  /** What the pointer holds. */
  protected readonly dragged = signal<Movable | null>(null);

  private readonly isFolder = computed(() => !['all', 'trash'].includes(this.place()));
  protected readonly folder = computed(() =>
    this.store.folders()?.find(({ id }) => id === this.place()),
  );
  /** Deleted, someone else's, or never there. */
  protected readonly missing = computed(
    () => this.isFolder() && this.store.folders() !== null && !this.folder(),
  );
  protected readonly canMoveFolder = computed(() => {
    const all = this.store.folders() ?? [];
    const folder = this.folder();
    return !!folder && (folder.parentId !== null || withInside(all, folder.id).size < all.length);
  });
  protected readonly heading = computed(() =>
    this.isFolder()
      ? (this.folder()?.name ?? 'Folder')
      : this.place() === 'trash'
        ? 'Trash'
        : 'All documents',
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
    // Also when another folder is opened, which keeps this page.
    effect(() => {
      this.place();
      untracked(() => {
        this.message.set('');
        this.refresh();
      });
    });
    effect(() => {
      const name = this.folder()?.name;
      if (name) this.tab.setTitle(`${name} - nib0`);
    });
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
      const { id } = await this.store.create(
        this.isFolder() && !this.missing() ? this.place() : null,
      );
      await this.router.navigate(['/doc', id]);
    });
    this.creating.set(false);
  }

  protected rename(document: Document): void {
    const naming: Naming = {
      heading: 'Rename document',
      action: 'Rename',
      name: document.title,
      save: (name) => this.store.rename(document.id, name),
      explain: notRenamed,
    };
    this.openDialog(NameDialog, naming, moreId(document)).closed.subscribe(() => {
      // Its new place is at the top, and an element that is moved loses the focus.
      this.focusOn(moreId(document));
    });
  }

  protected newFolder(parent: Folder | null): void {
    let created: Folder | undefined;
    const naming: Naming = {
      heading: parent ? `New folder in “${parent.name}”` : 'New folder',
      action: 'Create folder',
      name: '',
      save: async (name) => {
        created = await this.store.createFolder(name, parent?.id ?? null);
      },
      explain: (error) =>
        reasonOf(error, "The folder wasn't created. Reload the page, then try again."),
    };
    this.openDialog(NameDialog, naming, parent && MORE_FOLDER).closed.subscribe(() => {
      if (created) void this.go(`/docs/folder/${created.id}`);
    });
  }

  protected renameFolder(folder: Folder): void {
    const naming: Naming = {
      heading: 'Rename folder',
      action: 'Rename',
      name: folder.name,
      save: (name) => this.store.renameFolder(folder.id, name),
      explain: notRenamed,
    };
    this.openDialog(NameDialog, naming, MORE_FOLDER);
  }

  protected deleteFolder(folder: Folder): void {
    const inside = withInside(this.store.folders() ?? [], folder.id).size - 1;
    const others = inside === 1 ? ' and the folder inside it' : ` and the ${inside} folders inside`;
    let trashed = 0;
    const deletion: Deletion = {
      heading: `Delete the folder “${folder.name}”${inside ? others : ''}?`,
      text: 'The documents in it move to the trash. You can restore them there, but not the folder.',
      action: 'Delete folder',
      delete: async () => {
        trashed = await this.store.deleteFolder(folder.id);
      },
    };
    this.openDialog(DeleteDialog, deletion, MORE_FOLDER).closed.subscribe((isDeleted) => {
      if (!isDeleted) return;
      const moved =
        trashed === 0
          ? ''
          : trashed === 1
            ? '. 1 document moved to the trash'
            : `. ${trashed} documents moved to the trash`;
      this.toasts.show(`Deleted “${folder.name}”${moved}`);
      void this.go(folder.parentId ? `/docs/folder/${folder.parentId}` : '/docs');
    });
  }

  protected ofDocument(document: Document): Movable {
    return {
      name: nameOf(document),
      from: document.folderId,
      closed: new Set(),
      move: (folderId) => this.store.move(document.id, folderId),
    };
  }

  protected ofFolder(folder: Folder): Movable {
    return {
      name: folder.name,
      from: folder.parentId,
      closed: withInside(this.store.folders() ?? [], folder.id),
      move: (folderId) => this.store.moveFolder(folder.id, folderId),
    };
  }

  protected openMove(movable: Movable, returnTo: string): void {
    this.openDialog<{ folderId: string | null }>(
      MoveDialog,
      movable,
      returnTo,
      'input:checked',
    ).closed.subscribe((moved) => {
      if (!moved) return;
      this.sayMoved(movable, moved.folderId);
      this.focusOn(returnTo);
    });
  }

  protected grab(event: DragEvent, movable: Movable): void {
    if (this.place() === 'trash' && event.currentTarget instanceof HTMLLIElement) return;
    this.dragged.set(movable);
    const { dataTransfer, currentTarget } = event;
    // Not its address or its name: another program or tab has no use for them. Firefox
    // drags nothing without data.
    dataTransfer?.clearData();
    dataTransfer?.setData('application/x-nib0', 'move');
    if (currentTarget instanceof HTMLLIElement) {
      const { left, top } = currentTarget.getBoundingClientRect();
      dataTransfer?.setDragImage(currentTarget, event.clientX - left, event.clientY - top);
    }
  }

  protected drop(folderId: string): Promise<void> {
    return this.run(async () => {
      const movable = this.dragged();
      this.dragged.set(null);
      if (!movable) return;
      await movable.move(folderId);
      this.sayMoved(movable, folderId);
    });
  }

  protected duplicate(document: Document): Promise<void> {
    return this.run(async () => {
      const copy = await this.store.duplicate(document.id);
      this.toasts.show(`Created “${nameOf(copy)}”`);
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

  protected deleteForGood(document: Document): void {
    const deletion: Deletion = {
      heading: `Delete “${nameOf(document)}” for good?`,
      text: "You can't get it back.",
      action: 'Delete document',
      delete: async () => {
        if (await this.store.deleteForGood(document.id)) return;
        return "It wasn't deleted, because it's no longer in the trash.";
      },
    };
    this.openDialog(DeleteDialog, deletion, moreId(document)).closed.subscribe((isDeleted) => {
      if (!isDeleted) return;
      this.toasts.show(`Deleted “${nameOf(document)}”`);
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

  /**
   * `returnTo` is the id of the button that gets the focus back. Not the menu item that
   * opened the dialog, which is gone. Null for what had the focus before.
   */
  private openDialog<Result = boolean>(
    content: Type<unknown>,
    data: Naming | Deletion | Movable,
    returnTo: string | null,
    autoFocus = 'first-tabbable',
  ) {
    return this.dialog.open<Result>(content, {
      data,
      ariaLabelledBy: DIALOG_TITLE_ID,
      panelClass: 'dialog',
      backdropClass: 'backdrop',
      autoFocus,
      restoreFocus: returnTo ? `#${returnTo}` : true,
    });
  }

  private sayMoved(movable: Movable, folderId: string | null): void {
    const folder = this.store.folders()?.find(({ id }) => id === folderId);
    this.toasts.show(
      folder
        ? `Moved “${movable.name}” to “${folder.name}”`
        : `Moved “${movable.name}” out of its folder`,
      () => void this.run(async () => void (await movable.move(movable.from))),
    );
  }

  /** Opens another list. Screen readers continue at its heading. */
  private async go(path: string): Promise<void> {
    await this.router.navigateByUrl(path);
    // This page may be gone by then.
    afterNextRender(() => window.document.querySelector<HTMLElement>('h1')?.focus(), {
      injector: this.environment,
    });
  }

  /** Once the list is drawn. The heading, if the document has left it. */
  private focusOn(id: string): void {
    afterNextRender(
      () => (window.document.getElementById(id) ?? this.title().nativeElement).focus(),
      {
        injector: this.injector,
      },
    );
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
        reasonOf(
          error,
          "That didn't work, and nothing was changed. Reload the page, then try again.",
        ),
      );
    }
  }
}
