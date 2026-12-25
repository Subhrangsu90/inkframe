import { Component, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type CanDeactivateFn } from '@angular/router';
import { map } from 'rxjs';
import { LiveEditor } from '../live-editor';

/** `/doc/:id` */
@Component({
  selector: 'app-editor-page',
  imports: [LiveEditor],
  // The router keeps this page when only the id changes, so 'track' replaces the editor.
  template: `
    @for (id of [id()]; track id) {
      <app-live-editor [documentId]="id" />
    }
  `,
})
export class EditorPage {
  protected readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')),
    { requireSync: true },
  );
  private readonly editor = viewChild(LiveEditor);

  canLeave(): boolean {
    return (
      !this.editor()?.hasUnsaved() ||
      confirm("Your latest changes aren't saved yet. If you leave now, they are lost.")
    );
  }
}

export const canLeaveEditor: CanDeactivateFn<EditorPage> = (page) => page.canLeave();
