import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';
import { schema } from '@inkframe-ui/model';
import { baseKeymap } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import { EditorState, type Plugin } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

/** The document editor. ProseMirror holds the state; Angular keeps no copy of it. */
@Component({
  selector: 'ink-editor',
  template: '',
  // ProseMirror creates the elements inside, so scoped styles wouldn't reach them.
  encapsulation: ViewEncapsulation.None,
  styles: `
    ink-editor {
      display: block;
    }
    ink-editor .ProseMirror {
      position: relative;
      white-space: break-spaces;
      overflow-wrap: break-word;
      font-variant-ligatures: none;
    }
  `,
})
export class Editor {
  /**
   * ProseMirror plugins, such as those from `@inkframe-ui/editor/collab`. Read
   * once, when the editor is created. The extension system replaces this in Phase 1.
   */
  readonly plugins = input<readonly Plugin[]>([]);

  /** The name screen readers announce for the text area. */
  readonly label = input('Document');

  private view?: EditorView;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);

    // ProseMirror needs a browser, so nothing here runs during server rendering.
    afterNextRender(() => {
      this.view = new EditorView(host.nativeElement, {
        state: EditorState.create({
          schema,
          // The given plugins come first, so their shortcuts win.
          plugins: [...this.plugins(), keymap(baseKeymap)],
        }),
        attributes: () => ({
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': this.label(),
        }),
      });
    });
    inject(DestroyRef).onDestroy(() => this.view?.destroy());
  }
}
