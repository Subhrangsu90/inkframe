import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  isDevMode,
  untracked,
  ViewEncapsulation,
} from '@angular/core';
import {
  changeSetup,
  createSetup,
  DEFAULT_EXTENSIONS,
  EditorService,
  type EditorExtension,
  type EditorSetup,
} from '@inkframe-ui/editor/core';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

/** The document editor. ProseMirror holds the state; Angular keeps no copy of it. */
@Component({
  selector: 'ink-editor',
  template: '',
  providers: [EditorService],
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
      /* The cursor shows where the focus is. */
      outline: none;
    }
    ink-editor ::selection {
      background: var(--if-selection);
    }
  `,
})
export class Editor {
  /**
   * What the editor can do. A new list takes effect at once, unless the open
   * document has content that only a removed extension knows: then the old list stays.
   */
  readonly extensions = input<readonly EditorExtension[]>(DEFAULT_EXTENSIONS);

  /** The name screen readers announce for the text area. */
  readonly label = input('Document');

  /** The text can be read and copied, but not changed. */
  readonly readOnly = input(false);

  /** Reads this editor and sends it commands. */
  readonly service = inject(EditorService);

  private view?: EditorView;
  private setup?: EditorSetup;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);

    // ProseMirror needs a browser, so nothing here runs during server rendering.
    afterNextRender(() => {
      const { schema, plugins, made } = (this.setup = createSetup(this.extensions()));
      this.view = new EditorView(host.nativeElement, {
        state: EditorState.create({ schema, plugins: [...plugins] }),
        plugins: [this.service.connect(this.readOnly)],
        editable: () => !this.readOnly(),
        attributes: () => ({
          class: 'ink-document',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-readonly': String(this.readOnly()),
          'aria-label': this.label(),
        }),
      });
      this.service.use(made.keys());
    });
    // ProseMirror asks for `editable` again only when its props are set.
    effect(() => {
      this.readOnly();
      this.view?.setProps({});
    });
    effect(() => {
      const extensions = this.extensions();
      untracked(() => this.change(extensions));
    });
    inject(DestroyRef).onDestroy(() => {
      this.view?.destroy();
      this.service.disconnect();
    });
  }

  private change(extensions: readonly EditorExtension[]): void {
    const { view, setup } = this;
    if (!view || !setup || sameItems(extensions, setup.extensions)) return;
    const next = createSetup(extensions, setup);
    const state = changeSetup(view.state, next);
    if (state) {
      this.setup = next;
      view.updateState(state);
      this.service.use(next.made.keys());
    } else if (isDevMode()) {
      console.warn('The document still needs a removed extension, so the old list stays.');
    }
  }
}

const sameItems = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);
