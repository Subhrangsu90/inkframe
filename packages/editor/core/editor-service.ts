import { Injectable, signal, type Signal } from '@angular/core';
import type { Command, EditorState } from 'prosemirror-state';
import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

/**
 * Reads one editor and sends it commands. Each `<ink-editor>` has its own, as
 * `editor.service`, so several can share a page.
 */
@Injectable()
export class EditorService {
  private readonly connection = signal<{ view: EditorView; readOnly: Signal<boolean> } | null>(
    null,
  );
  private readonly current = signal<EditorState | null>(null);

  /** What ProseMirror holds now, or null while there is no editor, as on the server. */
  readonly state = this.current.asReadonly();

  /** Runs a command. Returns false when it doesn't apply here or the editor is read-only. */
  run(command: Command): boolean {
    const connection = this.connection();
    if (!connection || connection.readOnly()) return false;
    const { view } = connection;
    return command(view.state, view.dispatch, view);
  }

  /** Whether a command would do something now. In a template it stays up to date. */
  can(command: Command): boolean {
    const state = this.current();
    const connection = this.connection();
    if (!state || !connection || connection.readOnly()) return false;
    return command(state, undefined, connection.view);
  }

  /** @internal For `<ink-editor>`: the view plugin that reports each new state. */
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
  }
}
