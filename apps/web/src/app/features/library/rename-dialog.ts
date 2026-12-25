import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, required } from '@angular/forms/signals';
import type { Document } from '@inkframe/contracts';
import { ApiError } from '../../core/api';
import { failure, focusFirstError, UNREACHABLE } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Field } from '../../shared/ui/field';
import { FormError } from '../../shared/ui/form-error';
import { LibraryStore } from './library-store';

export const RENAME_TITLE_ID = 'rename-title';

@Component({
  selector: 'if-rename-dialog',
  imports: [Button, Field, FormError, FormField, FormRoot],
  template: `
    <h2 class="ui-title" [id]="titleId">Rename document</h2>
    <form class="grid gap-4" [formRoot]="form">
      <if-field label="Name" autocomplete="off" [formField]="form.title" />
      <if-form-error [form]="form" />
      <div class="flex justify-end gap-2">
        <button type="button" ifButton (click)="dialog.close()">Cancel</button>
        <button type="submit" ifButton look="main" [busy]="form().submitting()">Rename</button>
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
            return failure(
              error instanceof ApiError
                ? "The name wasn't changed. Reload the page, then try again."
                : UNREACHABLE,
            );
          }
        },
        onInvalid: focusFirstError,
      },
    },
  );
}
