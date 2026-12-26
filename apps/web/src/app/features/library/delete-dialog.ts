import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import type { Document } from '@nib0/contracts';
import { ApiError } from '../../core/api';
import { nameOf } from '../../core/documents/document-name';
import { LibraryStore } from '../../core/documents/library-store';
import { TOO_MANY, UNREACHABLE } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';

export const DELETE_TITLE_ID = 'delete-title';

/** Asks before a document is deleted for good. Closes with true once it is gone. */
@Component({
  selector: 'app-delete-dialog',
  imports: [Button, Icon],
  template: `
    <h2 class="ui-title break-words" [id]="titleId">Delete “{{ name }}” for good?</h2>
    <p>You can't get it back.</p>
    @if (message()) {
      <p class="flex gap-2 rounded-surface bg-danger-soft p-3 text-danger" role="alert">
        <app-icon name="alert" />{{ message() }}
      </p>
    }
    <div class="flex justify-end gap-2">
      <button type="button" appButton (click)="dialog.close()">Cancel</button>
      <button type="button" appButton look="danger" [busy]="deleting()" (click)="delete()">
        Delete document
      </button>
    </div>
  `,
  host: { class: 'grid gap-4 p-6' },
})
export class DeleteDialog {
  protected readonly titleId = DELETE_TITLE_ID;
  protected readonly dialog = inject<DialogRef<boolean>>(DialogRef);
  private readonly document = inject<Document>(DIALOG_DATA);
  private readonly store = inject(LibraryStore);
  protected readonly name = nameOf(this.document);
  protected readonly deleting = signal(false);
  protected readonly message = signal('');

  protected async delete(): Promise<void> {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.message.set('');
    try {
      if (await this.store.deleteForGood(this.document.id)) return this.dialog.close(true);
      this.message.set("It wasn't deleted, because it's no longer in the trash.");
    } catch (error) {
      this.message.set(
        !(error instanceof ApiError)
          ? UNREACHABLE
          : error.status === 429
            ? TOO_MANY
            : "It wasn't deleted. Reload the page, then try again.",
      );
    }
    this.deleting.set(false);
  }
}
