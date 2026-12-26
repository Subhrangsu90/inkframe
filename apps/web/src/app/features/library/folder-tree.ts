import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  type OnInit,
  output,
  type Signal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import type { Document, Folder } from '@nib0/contracts';
import { nameOf } from '../../core/documents/document-name';
import { foldersAround, foldersIn } from '../../core/documents/folder-tree';
import { LibraryStore } from '../../core/documents/library-store';
import { Icon } from '../../shared/ui/icon';
import type { Movable } from './dialogs';

/** The folders whose inside is shown, for as long as the tab is open. */
const open = signal<ReadonlySet<string>>(new Set());

/**
 * The person's folders in the sidebar. Opening one shows the folders in it, then its
 * documents. What is dragged can be dropped on a folder.
 */
@Component({
  selector: 'app-folder-tree',
  imports: [Icon, NgTemplateOutlet, RouterLink, RouterLinkActive],
  template: `
    <!-- role: Safari doesn't announce a list without bullets.
         No grid: Safari takes seconds to lay out grids in grids, 3 levels deep. -->
    <ul role="list" class="space-y-0.5" aria-label="Folders">
      <ng-container
        [ngTemplateOutlet]="level"
        [ngTemplateOutletContext]="{ $implicit: top(), depth: 0 }"
      />
    </ul>

    <ng-template #level let-folders let-depth="depth">
      @for (folder of folders; track folder.id) {
        @let isOpen = open().has(folder.id);
        <li class="space-y-0.5">
          <div class="relative" [style.--depth]="depth">
            <button
              type="button"
              class="absolute left-[calc(var(--depth)*14px)] flex h-8 w-(--fold) cursor-pointer items-center justify-center rounded-control text-muted hover:text-text max-md:h-(--nib-size-touch) pointer-coarse:h-(--nib-size-touch)"
              [attr.aria-label]="'Contents of ' + folder.name"
              [title]="isOpen ? 'Close folder' : 'Open folder'"
              [attr.aria-expanded]="isOpen"
              (click)="toggle(folder.id)"
            >
              <app-icon
                name="chevron-right"
                class="transition-transform duration-120"
                [class.rotate-90]="isOpen"
              />
            </button>
            <!-- draggable: Safari drags a plain link only after 40px, which is past the next row. -->
            <a
              draggable="true"
              class="nav-item pl-[calc(var(--depth)*14px+var(--fold))] -outline-offset-2 outline-accent-text"
              [class.outline-2]="target() === folder.id"
              [class.outline-dashed]="target() === folder.id"
              [routerLink]="['/docs/folder', folder.id]"
              routerLinkActive
              ariaCurrentWhenActive="page"
              [title]="folder.name"
              (click)="opened.emit()"
              (dragstart)="grabbed.emit({ event: $event, folder })"
              (dragover)="over($event, folder)"
              (dragleave)="target.set(null)"
              (drop)="drop($event, folder)"
            >
              <app-icon name="folder" /><span class="truncate">{{ folder.name }}</span>
            </a>
          </div>
          @if (isOpen) {
            @let list = store.list(folder.id);
            @let inside = foldersIn(this.folders(), folder.id);
            <ul role="list" class="space-y-0.5" [style.--depth]="depth + 1">
              <ng-container
                [ngTemplateOutlet]="level"
                [ngTemplateOutletContext]="{ $implicit: inside, depth: depth + 1 }"
              />
              @for (document of list?.items; track document.id) {
                <li>
                  <a
                    draggable="true"
                    class="nav-item pl-[calc(var(--depth)*14px+var(--fold))] aria-disabled:cursor-not-allowed"
                    [routerLink]="canOpen() ? ['/doc', document.id] : null"
                    [attr.aria-disabled]="canOpen() ? null : true"
                    [title]="nameOf(document)"
                    (click)="canOpen() && opened.emit()"
                    (dragstart)="grabbedDocument.emit({ event: $event, document })"
                  >
                    <app-icon class="text-muted" name="document" />
                    <span class="truncate">{{ nameOf(document) }}</span>
                  </a>
                </li>
              }
              @if (!list) {
                @if (canOpen()) {
                  <li class="py-1.5 pr-2 pl-[calc(var(--depth)*14px+var(--fold))]">
                    <span class="sr-only">Loading documents…</span>
                    <div class="skeleton h-5" aria-hidden="true"></div>
                  </li>
                }
              } @else if (list.nextCursor) {
                <li>
                  <button
                    type="button"
                    class="nav-item w-full cursor-pointer pl-[calc(var(--depth)*14px+var(--fold))] text-accent-text"
                    [attr.aria-label]="'Show more in ' + folder.name"
                    (click)="store.loadMore(folder.id)"
                  >
                    Show more
                  </button>
                </li>
              } @else if (list.items.length + inside.length === 0) {
                <li class="ui-small py-1.5 pl-[calc(var(--depth)*14px+var(--fold))] text-muted">
                  Empty folder
                </li>
              }
            </ul>
          }
        </li>
      }
    </ng-template>
  `,
  host: {
    // The arrow is as wide as a finger where the pointer is one.
    class:
      '[--fold:24px] max-md:[--fold:var(--nib-size-touch)] pointer-coarse:[--fold:var(--nib-size-touch)]',
    '(window:online)': 'refresh()',
  },
})
export class FolderTree implements OnInit {
  readonly folders = input.required<readonly Folder[]>();
  /** The id of the folder that is open on the page. */
  readonly current = input.required<string>();
  /** What the pointer holds, if anything. The signal itself: a drop can come before a redraw. */
  readonly dragged = input.required<Signal<Movable | null>>();
  /** Not without a connection: opening a document would show nothing. */
  readonly canOpen = input(true);
  readonly opened = output<void>();
  readonly grabbed = output<{ event: DragEvent; folder: Folder }>();
  readonly grabbedDocument = output<{ event: DragEvent; document: Document }>();
  /** The id of the folder it was dropped on. */
  readonly dropped = output<string>();

  protected readonly store = inject(LibraryStore);
  protected readonly foldersIn = foldersIn;
  protected readonly nameOf = nameOf;
  protected readonly open = open;
  protected readonly top = computed(() => foldersIn(this.folders(), null));
  /** The folder that would take what is dragged. */
  protected readonly target = signal<string | null>(null);

  /** As text, so that a refreshed list with the same folders is no change. */
  private readonly path = computed(() =>
    this.folders()
      .filter(({ id }) => id === this.current())
      .concat(foldersAround(this.folders(), this.current()))
      .map(({ id }) => id)
      .join(),
  );

  /** The folders whose documents can be seen here. The page itself loads the current one. */
  private readonly shown = computed(() =>
    this.folders()
      .filter(({ id }) => id !== this.current() && open().has(id))
      .filter(({ id }) =>
        foldersAround(this.folders(), id).every((around) => open().has(around.id)),
      )
      .map(({ id }) => id),
  );

  constructor() {
    // What is opened on the page is opened here too. After that the person may close it.
    effect(() => {
      const path = this.path().split(',').filter(Boolean);
      untracked(() => open.update((all) => new Set([...all, ...path])));
    });
    effect(() => {
      const unknown = this.shown().filter((id) => !this.store.list(id));
      untracked(() => this.load(unknown));
    });
  }

  /** They may have changed while this was not on the screen. */
  ngOnInit(): void {
    this.refresh();
  }

  protected refresh(): void {
    this.load(this.shown());
  }

  protected toggle(id: string): void {
    open.update((all) => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected over(event: DragEvent, { id }: Folder): void {
    const dragged = this.dragged()();
    if (!dragged || dragged.from === id || dragged.closed.has(id)) return;
    // Without this the browser doesn't let it drop here.
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.target.set(id);
  }

  protected drop(event: DragEvent, { id }: Folder): void {
    event.preventDefault();
    this.target.set(null);
    this.dropped.emit(id);
  }

  private load(ids: readonly string[]): void {
    for (const id of ids) void this.store.refreshFolder(id);
  }
}
