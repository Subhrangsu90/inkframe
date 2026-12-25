import {
  createExtension,
  historyButtons,
  isOwnUndoStep,
  type EditorExtension,
} from '@nib0-ui/editor/core';
import { getBody, type YDoc } from '@nib0-ui/model/ydoc';
import type { Node } from 'prosemirror-model';
import { Plugin, type Command, type PluginView } from 'prosemirror-state';
import { CellSelection, TableMap } from 'prosemirror-tables';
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
import { getItem, XmlElement, type RelativePosition, type Transaction } from 'yjs';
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
  let cells: ReturnType<typeof rememberCells> = null;
  return new Plugin({
    ...spec,
    props: {
      ...spec.props,
      editable(state) {
        return !stopped && (spec.props?.editable?.call(this, state) ?? true);
      },
    },
    filterTransaction: (tr) => !stopped || !tr.docChanged,
    appendTransaction(transactions, _before, { tr }) {
      if (!transactions.some((made) => made.getMeta(ySyncPluginKey)?.isChangeOrigin)) return null;
      const selection = cells?.find(tr.doc);
      cells = null;
      return selection ? tr.setSelection(selection) : null;
    },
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
      const remember = () => (cells = rememberCells(ydoc, view));
      ydoc.on('beforeAllTransactions', remember);
      ydoc.on('beforeObserverCalls', check);
      return {
        update: (view, before) => {
          if (!stopped) sync.update?.(view, before);
        },
        destroy: () => {
          ydoc.off('beforeAllTransactions', remember);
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
 * y-prosemirror makes a text selection in one cell of selected cells when someone else
 * changes the document. This finds the same cells again, wherever they are by then.
 */
function rememberCells(ydoc: YDoc, { state }: EditorView) {
  const { selection } = state;
  if (!(selection instanceof CellSelection)) return null;
  const body = getBody(ydoc);
  // The table, the row and the cell. The two documents have the same elements.
  const [anchor, head] = [selection.$anchorCell, selection.$headCell].map(($cell) =>
    [0, 1, 2].reduce<unknown>(
      (parent, depth) =>
        parent === body || parent instanceof XmlElement
          ? (parent as XmlElement).get($cell.index(depth))
          : null,
      body,
    ),
  );
  const place = (cell: unknown, doc: Node): number | null => {
    const path: number[] = [];
    for (let at = cell; at !== body; at = (at as XmlElement).parent) {
      if (!(at instanceof XmlElement) || !at.parent) return null;
      const index = (at.parent as XmlElement).toArray().indexOf(at);
      if (index < 0) return null;
      path.unshift(index);
    }
    let pos = 0;
    let parent = doc;
    for (const [depth, index] of path.entries()) {
      if (index >= parent.childCount) return null;
      for (let before = 0; before < index; before++) pos += parent.child(before).nodeSize;
      parent = parent.child(index);
      if (depth < path.length - 1) pos++;
    }
    return parent.type.spec['tableRole'] === 'cell' ? pos : null;
  };
  return {
    find(doc: Node): CellSelection | null {
      const [from, to] = [place(anchor, doc), place(head, doc)];
      if (from === null || to === null) return null;
      const table = doc.resolve(from).node(1);
      // Cells of an uneven table can't be selected (decision 0018).
      if (table !== doc.resolve(to).node(1) || TableMap.get(table).problems) return null;
      return CellSelection.create(doc, from, to);
    },
  };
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
    state: {
      init: (config, state) => (history ??= init(config, state)),
      apply(tr, value, before, after) {
        // Otherwise Yjs joins it with what was typed in the last half second.
        if (isOwnUndoStep(tr)) value.undoManager.stopCapturing();
        return apply.call(this, tr, value, before, after);
      },
    },
    view: (view) => {
      started ??= spec.view!(view);
      return {};
    },
  });
}
