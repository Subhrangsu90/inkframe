import { Component, DestroyRef, inject } from '@angular/core';
import { Editor } from '@inkframe-ui/editor';
import { createCollabPlugins } from '@inkframe-ui/editor/collab';
import { createYDoc } from '@inkframe-ui/model/ydoc';

/**
 * A document held only in this tab's memory. The id in the address isn't used
 * until the server and the live connection exist (steps 4 and 5 of Phase 0).
 */
@Component({
  selector: 'if-editor-page',
  imports: [Editor],
  template: `
    <p>Nothing is saved yet. Closing this tab deletes the text.</p>
    <ink-editor [plugins]="plugins" />
  `,
})
export class EditorPage {
  private readonly ydoc = createYDoc();
  protected readonly plugins = createCollabPlugins(this.ydoc);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.ydoc.destroy());
  }
}
