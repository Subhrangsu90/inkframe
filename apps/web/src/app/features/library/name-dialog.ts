import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, required } from '@angular/forms/signals';
import { failure, focusFirstError } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Field } from '../../shared/ui/field';
import { FormError } from '../../shared/ui/form-error';
import { DIALOG_TITLE_ID } from './dialogs';

export interface Naming {
  heading: string;
  /** What the main button says. */
  action: string;
  /** The name so far. */
  name: string;
  save: (name: string) => Promise<unknown>;
  /** The message when saving didn't work. */
  explain: (error: unknown) => string;
}

/** Asks for a name. Closes with true once it is saved. */
@Component({
  selector: 'app-name-dialog',
  imports: [Button, Field, FormError, FormField, FormRoot],
  template: `
    <h2 class="ui-title" [id]="titleId">{{ naming.heading }}</h2>
    <form class="grid gap-4" [formRoot]="form">
      <app-field label="Name" autocomplete="off" [formField]="form.name" />
      <app-form-error [form]="form" />
      <div class="flex justify-end gap-2">
        <button type="button" appButton (click)="dialog.close()">Cancel</button>
        <button type="submit" appButton look="main" [busy]="form().submitting()">
          {{ naming.action }}
        </button>
      </div>
    </form>
  `,
  host: { class: 'grid gap-4 p-6' },
})
export class NameDialog {
  protected readonly titleId = DIALOG_TITLE_ID;
  protected readonly dialog = inject<DialogRef<boolean>>(DialogRef);
  protected readonly naming = inject<Naming>(DIALOG_DATA);

  protected readonly form = form(
    signal({ name: this.naming.name }),
    (path) => {
      required(path.name, { message: 'Enter a name.' });
      maxLength(path.name, 255, { message: 'Use at most 255 characters.' });
    },
    {
      submission: {
        action: async (field) => {
          try {
            await this.naming.save(field.name().value());
            this.dialog.close(true);
            return undefined;
          } catch (error) {
            return failure(this.naming.explain(error));
          }
        },
        onInvalid: focusFirstError,
      },
    },
  );
}
