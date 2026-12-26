import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { asRows } from '../../core/documents/folder-tree';
import { LibraryStore } from '../../core/documents/library-store';
import { reasonOf } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { DIALOG_TITLE_ID, type Movable } from './dialogs';

/** Chooses a folder, and closes with it once the document or folder is there. */
@Component({
  selector: 'app-move-dialog',
  imports: [Button, Icon],
  template: `
    <h2 class="ui-title break-words" [id]="titleId">Move “{{ movable.name }}”</h2>
    <div class="-mx-2 max-h-[50dvh] overflow-y-auto p-1" role="radiogroup" aria-label="Folder">
      <label [class]="row">
        <input
          type="radio"
          name="folder"
          [class]="radio"
          [checked]="chosen() === null"
          (change)="chosen.set(null)"
        />
        No folder
      </label>
      @for (row of rows(); track row.folder.id) {
        <label [class]="this.row" [style.padding-left.px]="8 + row.level * 16">
          <input
            type="radio"
            name="folder"
            [class]="radio"
            [checked]="chosen() === row.folder.id"
            (change)="chosen.set(row.folder.id)"
          />
          <app-icon name="folder" />
          <span class="truncate" [title]="row.folder.name">{{ row.folder.name }}</span>
          @if (row.parent) {
            <span class="sr-only">in {{ row.parent.name }}</span>
          }
        </label>
      }
    </div>
    @if (message()) {
      <p class="flex gap-2 rounded-surface bg-danger-soft p-3 text-danger" role="alert">
        <app-icon name="alert" />{{ message() }}
      </p>
    }
    <div class="flex justify-end gap-2">
      <button type="button" appButton (click)="dialog.close()">Cancel</button>
      <button type="button" appButton look="main" [busy]="moving()" (click)="move()">Move</button>
    </div>
  `,
  host: { class: 'grid gap-4 p-6' },
})
export class MoveDialog {
  protected readonly titleId = DIALOG_TITLE_ID;
  protected readonly dialog = inject<DialogRef<{ folderId: string | null }>>(DialogRef);
  protected readonly movable = inject<Movable>(DIALOG_DATA);
  private readonly store = inject(LibraryStore);

  protected readonly row =
    'flex min-h-8 cursor-pointer items-center gap-2 rounded-control px-2 hover:bg-hover max-md:min-h-(--nib-size-touch) pointer-coarse:min-h-(--nib-size-touch)';
  protected readonly radio =
    'size-4.5 shrink-0 cursor-pointer appearance-none rounded-full border-[1.5px] border-control bg-page checked:border-[5px] checked:border-accent-text';
  protected readonly rows = computed(() =>
    asRows(this.store.folders() ?? []).filter(({ folder }) => !this.movable.closed.has(folder.id)),
  );
  protected readonly chosen = signal(this.movable.from);
  protected readonly moving = signal(false);
  protected readonly message = signal('');

  protected async move(): Promise<void> {
    if (this.moving()) return;
    const folderId = this.chosen();
    if (folderId === this.movable.from) return this.dialog.close();
    this.moving.set(true);
    this.message.set('');
    try {
      await this.movable.move(folderId);
      this.dialog.close({ folderId });
    } catch (error) {
      this.message.set(reasonOf(error, "It wasn't moved. Reload the page, then try again."));
    }
    this.moving.set(false);
  }
}
