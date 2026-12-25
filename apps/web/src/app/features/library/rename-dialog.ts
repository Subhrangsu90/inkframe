import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, required } from '@angular/forms/signals';
import type { Document } from '@nib0/contracts';
import { failure, focusFirstError, notRenamed } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Field } from '../../shared/ui/field';
import { FormError } from '../../shared/ui/form-error';
import { LibraryStore } from '../../core/documents/library-store';

export const RENAME_TITLE_ID = 'rename-title';

@Component({
  selector: 'app-rename-dialog',
  imports: [Button, Field, FormError, FormField, FormRoot],
  template: `
    <h2 class="ui-title" [id]="titleId">Rename document</h2>
    <form class="grid gap-4" [formRoot]="form">
      <app-field label="Name" autocomplete="off" [formField]="form.title" />
      <app-form-error [form]="form" />
      <div class="flex justify-end gap-2">
        <button type="button" appButton (click)="dialog.close()">Cancel</button>
        <button type="submit" appButton look="main" [busy]="form().submitting()">Rename</button>
      </div>
    </form>
  `,
  host: { class: 'grid gap-4 p-6' },
})
export class RenameDialog {
  protected readonly titleId = RENAME_TITLE_ID;
  protected readonly dialog = inject(DialogRef);
  private readonly document = inject<Document>(DIALOG_DATA);
  private readonly store = inject(LibraryStore);

  protected readonly form = form(
    signal({ title: this.document.title }),
    (path) => {
      required(path.title, { message: 'Enter a name.' });
      maxLength(path.title, 255, { message: 'Use at most 255 characters.' });
    },
    {
      submission: {
        action: async (field) => {
          try {
            await this.store.rename(this.document.id, field.title().value());
            this.dialog.close();
            return undefined;
          } catch (error) {
            return failure(notRenamed(error));
          }
        },
        onInvalid: focusFirstError,
      },
    },
  );
}
