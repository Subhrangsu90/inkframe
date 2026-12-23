import { getBody, type YDoc } from '@inkframe-ui/model/ydoc';
import { keymap } from 'prosemirror-keymap';
import type { Command, Plugin } from 'prosemirror-state';
import { redo, undo, ySyncPlugin, yUndoPlugin } from 'y-prosemirror';

// Always handled, even with nothing to undo. Otherwise the browser would run
// its own undo, which knows nothing about the document.
const undoKey: Command = (state) => {
  undo(state);
  return true;
};
const redoKey: Command = (state) => {
  redo(state);
  return true;
};

/**
 * Binds one editor to the body of a Yjs document, with an undo that reverts only
 * this person's edits. Create a new set for each editor. The caller owns the
 * document and destroys it.
 */
export function createCollabPlugins(ydoc: YDoc): Plugin[] {
  return [
    // The undo plugin reads the sync plugin's state, so sync comes first.
    ySyncPlugin(getBody(ydoc)),
    yUndoPlugin(),
    keymap({ 'Mod-z': undoKey, 'Mod-y': redoKey, 'Shift-Mod-z': redoKey }),
  ];
}
