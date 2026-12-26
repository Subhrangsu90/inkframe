import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Document } from '@nib0/contracts';
import { nameOf } from '../../core/documents/document-name';
import { fullTime, timeAgo } from '../../shared/time';
import { Icon } from '../../shared/ui/icon';

export type View = 'grid' | 'list';

/** The button whose menu opens the dialogs about a document. */
export const moreId = ({ id }: Document): string => `more-${id}`;

/** One document: a card, or a row in the list view and always on phones. */
@Component({
  selector: 'li[appDocumentItem]',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, Icon, RouterLink],
  template: `
    @if (view() === 'grid') {
      <!-- Stands for the first page until real previews exist. -->
      <div class="hidden h-33 overflow-hidden bg-desk px-7 pt-4.5 md:block" aria-hidden="true">
        <div class="grid h-35 content-start gap-1.5 bg-page p-3.5 shadow-page">
          <i class="block h-1.5 w-3/5 bg-control"></i>
          <i class="block h-[3px] bg-line"></i>
          <i class="block h-[3px] bg-line"></i>
          <i class="block h-[3px] w-4/5 bg-line"></i>
          <i class="block h-[3px] bg-line"></i>
          <i class="block h-[3px] w-1/2 bg-line"></i>
        </div>
      </div>
    }
    <div class="flex items-center gap-2 py-2 pr-1 pl-3" [class.md:py-1]="view() === 'list'">
      <div class="min-w-0 flex-1" [class]="view() === 'list' ? 'md:flex md:items-center' : ''">
        <!-- The link covers the whole card. The More button lies above it. -->
        <a
          draggable="true"
          class="ui-strong block truncate after:absolute after:inset-0 aria-disabled:cursor-not-allowed"
          [class.md:flex-1]="view() === 'list'"
          [routerLink]="canOpen() ? ['/doc', document().id] : null"
          [attr.aria-disabled]="canOpen() ? null : true"
          >{{ name() }}</a
        >
        <time
          class="ui-caption block truncate text-muted"
          [class.md:w-48]="view() === 'list'"
          [attr.datetime]="time()"
          [title]="fullTime()"
          >{{ when() }}</time
        >
      </div>
      <button
        type="button"
        class="icon-button relative"
        [id]="moreId(document())"
        [attr.aria-label]="'More for ' + name()"
        [title]="'More for ' + name()"
        [cdkMenuTriggerFor]="menu"
      >
        <app-icon name="more" />
      </button>
    </div>

    <ng-template #menu>
      <div class="menu" cdkMenu>
        @if (document().deletedAt) {
          <button
            type="button"
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="restore.emit()"
          >
            <app-icon name="restore" />Restore
          </button>
          <div class="my-1 h-px bg-line" role="separator"></div>
          <button
            type="button"
            class="menu-item text-danger"
            cdkMenuItem
            (cdkMenuItemTriggered)="deleteForGood.emit()"
          >
            <app-icon name="trash" />Delete for good
          </button>
        } @else {
          <button
            type="button"
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="rename.emit()"
          >
            <app-icon name="pencil" />Rename
          </button>
          <button
            type="button"
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="duplicate.emit()"
          >
            <app-icon name="copy" />Duplicate
          </button>
          @if (canMove()) {
            <button
              type="button"
              class="menu-item"
              cdkMenuItem
              (cdkMenuItemTriggered)="move.emit()"
            >
              <app-icon name="folder-input" />Move to folder
            </button>
          }
          <div class="my-1 h-px bg-line" role="separator"></div>
          <button
            type="button"
            class="menu-item text-danger"
            cdkMenuItem
            (cdkMenuItemTriggered)="trash.emit()"
          >
            <app-icon name="trash" />Move to trash
          </button>
        }
      </div>
    </ng-template>
  `,
  host: {
    class: 'relative border-line bg-page max-md:border-b',
    '[class]':
      "view() === 'grid' ? 'md:overflow-hidden md:rounded-surface md:border' : 'border-b hover:bg-hover'",
  },
})
export class DocumentItem {
  readonly document = input.required<Document>();
  readonly view = input.required<View>();
  /** Not without a connection: opening it would show nothing. */
  readonly canOpen = input(true);
  /** Not while there are no folders. */
  readonly canMove = input(false);
  readonly rename = output<void>();
  readonly duplicate = output<void>();
  readonly move = output<void>();
  readonly trash = output<void>();
  readonly restore = output<void>();
  readonly deleteForGood = output<void>();

  protected readonly moreId = moreId;
  protected readonly name = computed(() => nameOf(this.document()));
  protected readonly time = computed(() => this.document().deletedAt ?? this.document().updatedAt);
  protected readonly when = computed(
    () => `${this.document().deletedAt ? 'Deleted' : 'Edited'} ${timeAgo(this.time())}`,
  );
  protected readonly fullTime = computed(() => fullTime(this.time()));
}
