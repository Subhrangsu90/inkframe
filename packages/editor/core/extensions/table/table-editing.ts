import {
  NodeSelection,
  Plugin,
  Selection,
  type EditorState,
  type Transaction,
} from 'prosemirror-state';
import {
  cellAround,
  CellSelection,
  handlePaste,
  isInTable,
  tableEditing,
  TableMap,
} from 'prosemirror-tables';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { runOn } from '../../compose';
import { isHeaderRow, isTable, repairTable, setHeaderRow, tablePos } from './table-commands';

/** Changes from other people, and from Yjs in general, are not a new step in the history. */
const isOwn = (tr: Transaction) => tr.getMeta('addToHistory') !== false;

const isUneven = (state: { doc: EditorState['doc'] }, pos: number) =>
  !!TableMap.get(state.doc.nodeAt(pos)!).problems;

/**
 * Selecting cells, and keys and pasting in them, from prosemirror-tables. Its own repair
 * of tables is left out: it runs in every open editor at once. Here a table is repaired
 * only when this person's own change left it uneven, or when they select its cells.
 */
export function tableCells(): Plugin {
  const { spec } = tableEditing();
  let view: EditorView | undefined;
  const isEditable = () => view?.editable ?? true;

  return new Plugin({
    ...spec,
    view: (created) => {
      view = created;
      return {};
    },
    props: {
      ...spec.props,
      // Three clicks select a paragraph, as everywhere else.
      handleTripleClick: undefined,
      handlePaste: pasteInTable,
      decorations(state) {
        const { selection } = state;
        if (selection instanceof CellSelection) return spec.props!.decorations!.call(this, state);
        const $cell = isEditable() ? cellAround(selection.$head) : null;
        if (!$cell) return null;
        const end = $cell.pos + $cell.nodeAfter!.nodeSize;
        return DecorationSet.create(state.doc, [
          Decoration.node($cell.pos, end, { class: 'nib-active-cell' }),
        ]);
      },
    },
    appendTransaction(transactions, before, state) {
      const { tr } = state;
      const own = isEditable() && transactions.every(isOwn);
      if (own && transactions.some(({ docChanged }) => docChanged)) {
        repairOwnTables(tr, transactions, before);
      }

      const { selection } = tr;
      const cells =
        selection instanceof CellSelection ||
        (selection instanceof NodeSelection && !!selection.node.type.spec['tableRole']);
      if (cells) {
        const pos = selection.$from.depth ? selection.$from.before(1) : selection.from;
        if (isUneven(tr, pos)) {
          if (own) repairTable(tr, pos);
          else tr.setSelection(Selection.near(tr.doc.resolve(selection.from), 1));
        }
      }
      // With the same state twice, it only corrects the selection.
      runOn(tr, (now, dispatch) => {
        const corrected = spec.appendTransaction!.call(this, [], now, now);
        if (corrected) dispatch?.(corrected);
        return !!corrected;
      });
      return tr.docChanged || tr.selectionSet ? tr : null;
    },
  });
}

/** The tables this change left uneven. One that already was stays as it is. */
function repairOwnTables(
  tr: Transaction,
  transactions: readonly Transaction[],
  before: EditorState,
): void {
  const uneven: number[] = [];
  tr.doc.forEach((node, pos) => {
    if (!isTable(node) || !TableMap.get(node).problems) return;
    const old = transactions.reduceRight((at, { mapping }) => mapping.invert().map(at), pos);
    const oldNode = before.doc.nodeAt(old);
    if (!isTable(oldNode) || !TableMap.get(oldNode!).problems) uneven.push(pos);
  });
  for (const pos of uneven.reverse()) repairTable(tr, pos);
}

/** Copied cells take the place of cells. The first row stays the header, and no other row is one. */
function pasteInTable(
  view: EditorView,
  event: ClipboardEvent,
  slice: Parameters<typeof handlePaste>[2],
): boolean {
  if (!isInTable(view.state)) return false;
  const pos = tablePos(view.state);
  const even = view.state.tr;
  repairTable(even, pos);
  const state = even.docChanged ? view.state.apply(even) : view.state;
  const header = isHeaderRow(state.doc.nodeAt(pos)!);

  const dispatch = (tr: Transaction) => {
    const { selection } = tr;
    if (selection instanceof CellSelection) {
      selection.forEachCell((cell, at) => {
        if (cell.attrs['header']) tr.setNodeAttribute(at, 'header', null);
      });
      // Also the cells that made room in it.
      if (header) setHeaderRow(tr, pos, true);
    }
    if (even.docChanged) view.dispatch(even);
    view.dispatch(tr.setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView());
  };
  // It uses only these two.
  return handlePaste({ state, dispatch } as unknown as EditorView, event, slice);
}
