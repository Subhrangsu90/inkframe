import { computed, Injectable, signal, type Signal } from '@angular/core';
import type { Command, EditorState } from 'prosemirror-state';
import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { EditorExtension } from './extension';

/**
 * Reads one editor and sends it commands. Each `<nib-editor>` has its own, as
 * `editor.service`, so several can share a page.
 */
@Injectable()
export class EditorService {
  private readonly connection = signal<{ view: EditorView; readOnly: Signal<boolean> } | null>(
    null,
  );
  private readonly current = signal<EditorState | null>(null);
  private readonly used = signal<readonly EditorExtension[]>([]);

  /** The extensions at work, without those that another one replaces. */
  readonly extensions = this.used.asReadonly();

  /** What ProseMirror holds now, or null while there is no editor, as on the server. */
  readonly state = this.current.asReadonly();

  /** For measuring, and for events on the text. Change the document with `run`. */
  readonly view = computed(() => this.connection()?.view ?? null);

  /** Also true while there is no editor. */
  readonly readOnly = computed(() => this.connection()?.readOnly() ?? true);

  /** Runs a command. Returns false when it doesn't apply here or the editor is read-only. */
  run(command: Command): boolean {
    const connection = this.connection();
    if (!connection || connection.readOnly()) return false;
    const { view } = connection;
    return command(view.state, view.dispatch, view);
  }

  /**
   * Runs a command that only looks at the text, such as a search. It also works in a
   * read-only editor. What would change the document is left out.
   */
  look(command: Command): boolean {
    const view = this.view();
    if (!view) return false;
    return command(view.state, (tr) => void (tr.docChanged || view.dispatch(tr)), view);
  }

  /** Whether a command would do something now. In a template it stays up to date. */
  can(command: Command): boolean {
    const state = this.current();
    const connection = this.connection();
    if (!state || !connection || connection.readOnly()) return false;
    return command(state, undefined, connection.view);
  }

  /** Puts the cursor back where it was in the text. */
  focus(): void {
    this.connection()?.view.focus();
  }

  /** @internal */
  use(extensions: Iterable<EditorExtension>): void {
    this.used.set([...extensions]);
  }

  /** @internal For `<nib-editor>`: the view plugin that reports each new state. */
  connect(readOnly: Signal<boolean>): Plugin {
    return new Plugin({
      view: (view) => {
        this.connection.set({ view, readOnly });
        this.current.set(view.state);
        return { update: () => this.current.set(view.state) };
      },
    });
  }

  /** @internal */
  disconnect(): void {
    this.connection.set(null);
    this.current.set(null);
    this.used.set([]);
  }
}
