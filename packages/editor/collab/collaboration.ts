import { createExtension, type EditorExtension } from '@inkframe-ui/editor/core';
import { getBody, type YDoc } from '@inkframe-ui/model/ydoc';
import { Plugin, type Command, type PluginView } from 'prosemirror-state';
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
 * this person's edits. The caller owns the document and destroys it.
 */
export const collaboration = (ydoc: YDoc): EditorExtension =>
  createExtension({
    name: 'collaboration',
    replaces: ['history'],
    shortcuts: { 'Mod-z': undoKey, 'Mod-y': redoKey, 'Shift-Mod-z': redoKey },
    // The undo plugin reads the sync plugin's state, so sync comes first.
    plugins: () => [ySyncPlugin(getBody(ydoc)), lastingUndoPlugin()],
  });

/**
 * ProseMirror restarts every plugin when the list of extensions changes, and
 * y-prosemirror's undo then stops recording for good. This one starts once and
 * keeps its history. Yjs cleans it up when the document is destroyed.
 */
function lastingUndoPlugin(): Plugin {
  const { spec } = yUndoPlugin();
  const { init, apply } = spec.state!;
  let history: ReturnType<typeof init> | undefined;
  let started: PluginView | undefined;
  return new Plugin({
    ...spec,
    state: { init: (config, state) => (history ??= init(config, state)), apply },
    view: (view) => {
      started ??= spec.view!(view);
      return {};
    },
  });
}
