import { history as historyPlugin, redo, undo } from 'prosemirror-history';
import type { Command } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { historyButtons } from '../../toolbar-button';

// Always handled, even with nothing to undo. Otherwise the browser would run
// its own undo, which knows nothing about the document.
const always =
  (command: Command): Command =>
  (state, dispatch, view) => {
    command(state, dispatch, view);
    return true;
  };

/** Undo and redo for a document only this editor changes. `/collab` replaces it. */
export const history = createExtension({
  name: 'history',
  shortcuts: { 'Mod-z': always(undo), 'Mod-y': always(redo), 'Shift-Mod-z': always(redo) },
  plugins: () => [historyPlugin()],
  toolbar: historyButtons(undo, redo),
});
