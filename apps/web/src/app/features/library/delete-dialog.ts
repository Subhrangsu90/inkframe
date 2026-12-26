import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { reasonOf } from '../../shared/forms';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { DIALOG_TITLE_ID } from './dialogs';

export interface Deletion {
  /** Names what is deleted. */
  heading: string;
  /** What happens then. */
  text: string;
  action: string;
  /** Answers with a message if it wasn't deleted. */
  delete: () => Promise<string | void>;
}

/** Asks before something is deleted. Closes with true once it is gone. */
@Component({
  selector: 'app-delete-dialog',
  imports: [Button, Icon],
  template: `
    <h2 class="ui-title break-words" [id]="titleId">{{ deletion.heading }}</h2>
    <p>{{ deletion.text }}</p>
    @if (message()) {
      <p class="flex gap-2 rounded-surface bg-danger-soft p-3 text-danger" role="alert">
        <app-icon name="alert" />{{ message() }}
      </p>
    }
    <div class="flex justify-end gap-2">
      <button type="button" appButton (click)="dialog.close()">Cancel</button>
      <button type="button" appButton look="danger" [busy]="deleting()" (click)="delete()">
        {{ deletion.action }}
      </button>
    </div>
  `,
  host: { class: 'grid gap-4 p-6' },
})
export class DeleteDialog {
  protected readonly titleId = DIALOG_TITLE_ID;
  protected readonly dialog = inject<DialogRef<boolean>>(DialogRef);
  protected readonly deletion = inject<Deletion>(DIALOG_DATA);
  protected readonly deleting = signal(false);
  protected readonly message = signal('');

  protected async delete(): Promise<void> {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.message.set('');
    try {
      const message = await this.deletion.delete();
      if (!message) return this.dialog.close(true);
      this.message.set(message);
    } catch (error) {
      this.message.set(reasonOf(error, "It wasn't deleted. Reload the page, then try again."));
    }
    this.deleting.set(false);
  }
}
