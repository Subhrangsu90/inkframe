import { createExtension, historyButtons, type EditorExtension } from '@nib0-ui/editor/core';
import { getBody, type YDoc } from '@nib0-ui/model/ydoc';
import { Plugin, type Command, type PluginView } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import {
  redo,
  redoCommand,
  undo,
  undoCommand,
  ySyncPlugin,
  ySyncPluginKey,
  yUndoPlugin,
} from 'y-prosemirror';
import { getItem, type RelativePosition, type Transaction } from 'yjs';
import { changesAreKnown, isKnownFragment } from './unknown-content';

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

export interface CollaborationOptions {
  /**
   * The document has content that this editor doesn't know, so the editor stopped:
   * it shows no more changes and takes none. The Yjs document is untouched. `shown`
   * is false when the document could not be shown at all.
   */
  readonly onUnknownContent?: (shown: boolean) => void;
}

/**
 * Binds one editor to the body of a Yjs document, with an undo that reverts only
 * this person's edits. The caller owns the document and destroys it.
 */
export const collaboration = (
  ydoc: YDoc,
  { onUnknownContent }: CollaborationOptions = {},
): EditorExtension =>
  createExtension({
    name: 'collaboration',
    replaces: ['history'],
    shortcuts: { 'Mod-z': undoKey, 'Mod-y': redoKey, 'Shift-Mod-z': redoKey },
    // The undo plugin reads the sync plugin's state, so sync comes first.
    plugins: () => [guardedSyncPlugin(ydoc, onUnknownContent), lastingUndoPlugin()],
    toolbar: historyButtons(undoCommand, redoCommand),
  });

/**
 * y-prosemirror deletes what its schema doesn't know: a block, or a whole run of
 * text with one unknown format. That would delete it for everyone, so this looks
 * first, and stops before y-prosemirror reads the change.
 */
function guardedSyncPlugin(
  ydoc: YDoc,
  onUnknownContent?: CollaborationOptions['onUnknownContent'],
): Plugin {
  const { spec } = ySyncPlugin(getBody(ydoc));
  let stopped = false;
  return new Plugin({
    ...spec,
    props: {
      ...spec.props,
      editable(state) {
        return !stopped && (spec.props?.editable?.call(this, state) ?? true);
      },
    },
    filterTransaction: (tr) => !stopped || !tr.docChanged,
    view: (view) => {
      const { schema } = view.state;
      stopped = !isKnownFragment(getBody(ydoc), schema);
      if (stopped) {
        onUnknownContent?.(false);
        return {};
      }
      const sync = spec.view!(view);
      // Yjs calls this before the observers of the change. What this editor
      // writes itself is always known.
      const check = (transaction: Transaction) => {
        if (!stopped) forgetDeletedSelection(ydoc, view);
        if (stopped || transaction.local || changesAreKnown(transaction, schema)) return;
        stopped = true;
        sync.destroy?.();
        // Makes ProseMirror ask again whether it is editable.
        view.setProps({});
        onUnknownContent?.(true);
      };
      ydoc.on('beforeObserverCalls', check);
      return {
        update: (view, before) => {
          if (!stopped) sync.update?.(view, before);
        },
        destroy: () => {
          ydoc.off('beforeObserverCalls', check);
          sync.destroy?.();
        },
      };
    },
  });
}

/**
 * y-prosemirror fails when a selected block, such as a divider, is deleted by
 * someone else, and the editor would then miss that change. As a text selection,
 * it moves to the nearest text instead.
 */
function forgetDeletedSelection(ydoc: YDoc, view: EditorView): void {
  const selection: { type: string; anchor: RelativePosition } | null | undefined =
    ySyncPluginKey.getState(view.state)?.binding?.beforeTransactionSelection;
  if (selection?.type !== 'node') return;
  const { item } = selection.anchor;
  if (!item || getItem(ydoc.store, item).deleted) selection.type = 'text';
}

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
