import { columnShares, type HighlightColor } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import {
  EditorState,
  Selection,
  TextSelection,
  type Command,
  type Transaction,
} from 'prosemirror-state';
import {
  addColumn,
  addRow,
  cellAround,
  CellSelection,
  deleteColumn,
  deleteRow,
  goToNextCell,
  isInTable,
  selectedRect,
  TableMap,
  type TableRect,
} from 'prosemirror-tables';
import { runOn } from '../../compose';

/** A table stands directly in the document, so it is always the first block around its text. */
export const tablePos = ({ selection }: { selection: Selection }): number =>
  selection.$head.before(1);

export const isTable = (node: Node | null | undefined): boolean =>
  node?.type.spec['tableRole'] === 'table';

export const isHeaderRow = (table: Node): boolean =>
  table.firstChild!.children.every((cell) => cell.attrs['header']);

/** `selectedRect` reads nothing but the selection. */
const rectOf = (tr: Transaction): TableRect => selectedRect(tr as unknown as EditorState);

/** Attributes only, so what someone else types in these cells is kept. */
export function setHeaderRow(tr: Transaction, pos: number, header: boolean): void {
  let cell = pos + 2;
  for (const { attrs, nodeSize } of tr.doc.nodeAt(pos)!.firstChild!.children) {
    const next = header || null;
    if (attrs['header'] !== next) tr.setNodeAttribute(cell, 'header', next);
    cell += nodeSize;
  }
}

/**
 * Gives every row the same number of cells. Two people's edits together can leave some
 * out. Only a person's own change may call this: if every open editor did it by itself,
 * each would add a cell for the same gap, and the table would grow without end.
 */
export function repairTable(tr: Transaction, pos: number): void {
  const hasHeader = isHeaderRow(tr.doc.nodeAt(pos)!);
  // Every round makes some cells smaller, or fills the gaps, which is the last one.
  for (let round = 0; round < 100; round++) {
    const table = tr.doc.nodeAt(pos)!;
    const problems = TableMap.get(table).problems ?? [];
    if (!problems.length) break;
    const gaps = new Map<number, number>();
    for (const problem of problems) {
      if (problem.type === 'missing') {
        gaps.set(problem.row, problem.n);
      } else if (problem.type === 'overlong_rowspan') {
        const { rowspan } = table.nodeAt(problem.pos)!.attrs;
        tr.setNodeAttribute(pos + 1 + problem.pos, 'rowspan', rowspan - problem.n);
      } else if (problem.type === 'collision') {
        tr.setNodeAttribute(pos + 1 + problem.pos, 'colspan', 1);
        tr.setNodeAttribute(pos + 1 + problem.pos, 'rowspan', 1);
      }
    }
    if (gaps.size < problems.length) continue;
    // At the end of each row, from the last to the first, so that the positions stay right.
    let end = pos + table.nodeSize - 1;
    for (let row = table.childCount - 1; row >= 0; row--) {
      const missing = gaps.get(row) ?? 0;
      const cell = () => table.type.schema.nodes['table_cell'].createAndFill()!;
      if (missing) tr.insert(end - 1, Array.from({ length: missing }, cell));
      end -= table.child(row).nodeSize;
    }
  }
  if (hasHeader) setHeaderRow(tr, pos, true);
}

/** A command that changes the table around the selection. */
const inTable =
  (change: (tr: Transaction, rect: TableRect) => boolean): Command =>
  (state, dispatch) => {
    if (!isInTable(state)) return false;
    const { tr } = state;
    repairTable(tr, tablePos(state));
    // On its own transaction, because prosemirror-tables counts from the start of one.
    const applies = runOn(tr, (even, send) => {
      const next = even.tr;
      if (!change(next, selectedRect(even))) return false;
      send?.(next);
      return true;
    });
    if (!applies) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** Puts the cursor in the cell at this place, or in the nearest one. */
function goTo(tr: Transaction, tableStart: number, row: number, column: number): void {
  const { map, width, height } = TableMap.get(tr.doc.nodeAt(tableStart - 1)!);
  const cell = map[Math.min(row, height - 1) * width + Math.min(column, width - 1)];
  tr.setSelection(Selection.near(tr.doc.resolve(tableStart + cell + 1)));
}

/** A new cell looks like the one it was added beside. */
function copyLook(tr: Transaction, cell: number, from: Node, background: boolean): void {
  const align: unknown = from.firstChild!.attrs['align'] ?? null;
  if (align) tr.setNodeAttribute(cell + 1, 'align', align);
  if (background && from.attrs['background']) {
    tr.setNodeAttribute(cell, 'background', from.attrs['background']);
  }
}

function insertRow(tr: Transaction, rect: TableRect, at: number, column: number): void {
  const { tableStart, table } = rect;
  addRow(tr, rect, at);
  const next = tr.doc.nodeAt(tableStart - 1)!;
  const { map, width } = TableMap.get(next);
  const beside = at === 0 ? 1 : at - 1;
  for (let col = 0; col < width; col++) {
    const [cell, from] = [map[at * width + col], map[beside * width + col]];
    // A cell that covers several rows only became taller.
    if (cell === from || (col > 0 && cell === map[at * width + col - 1])) continue;
    const isBelowHeader = at === 1 && isHeaderRow(table);
    copyLook(tr, tableStart + cell, next.nodeAt(from)!, !isBelowHeader);
  }
  goTo(tr, tableStart, at, column);
}

/** A header row stays the first row. */
export const addTableRow = (side: 'above' | 'below'): Command =>
  inTable((tr, rect) => {
    const at = side === 'above' ? rect.top : rect.bottom;
    if (at === 0 && isHeaderRow(rect.table)) return false;
    insertRow(tr, rect, at, rect.left);
    return true;
  });

export const addTableColumn = (side: 'left' | 'right'): Command =>
  inTable((tr, rect) => {
    const { tableStart, table } = rect;
    const at = side === 'left' ? rect.left : rect.right;
    addColumn(tr, rect, at);
    const next = tr.doc.nodeAt(tableStart - 1)!;
    const { map, width, height } = TableMap.get(next);
    const beside = at === 0 ? 1 : at - 1;
    for (let row = 0; row < height; row++) {
      const [cell, from] = [map[row * width + at], map[row * width + beside]];
      if (cell === from || (row > 0 && cell === map[(row - 1) * width + at])) continue;
      copyLook(tr, tableStart + cell, next.nodeAt(from)!, true);
    }
    if (isHeaderRow(table)) setHeaderRow(tr, tableStart - 1, true);
    if (table.attrs['widths']) {
      const shares = columnShares(table.attrs['widths'], width - 1);
      shares.splice(at, 0, shares[at === 0 ? 0 : at - 1]);
      tr.setNodeAttribute(tableStart - 1, 'widths', columnShares(shares, width));
    }
    goTo(tr, tableStart, rect.top, at);
    return true;
  });

function removeTable(tr: Transaction, pos: number): void {
  const end = pos + tr.doc.nodeAt(pos)!.nodeSize;
  if (tr.doc.childCount > 1) tr.delete(pos, end);
  else tr.replaceWith(pos, end, tr.doc.type.schema.nodes['paragraph'].create());
  tr.setSelection(Selection.near(tr.doc.resolve(pos)));
}

export const deleteTable: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  const { tr } = state;
  removeTable(tr, tablePos(state));
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** Deletes the selected rows, and with the last one the table. */
export const deleteTableRows: Command = inTable((tr, { tableStart, map, top, bottom, left }) => {
  if (bottom - top === map.height) removeTable(tr, tableStart - 1);
  else if (runOn(tr, deleteRow)) goTo(tr, tableStart, top, left);
  return true;
});

/** Deletes the selected columns, and with the last one the table. */
export const deleteTableColumns: Command = inTable((tr, rect) => {
  const { tableStart, table, map, top, left, right } = rect;
  if (right - left === map.width) {
    removeTable(tr, tableStart - 1);
  } else if (runOn(tr, deleteColumn)) {
    if (table.attrs['widths']) {
      const shares = columnShares(table.attrs['widths'], map.width);
      shares.splice(left, right - left);
      tr.setNodeAttribute(tableStart - 1, 'widths', columnShares(shares, shares.length));
    }
    goTo(tr, tableStart, top, left);
  }
  return true;
});

export const hasHeaderRow = (state: EditorState): boolean =>
  isInTable(state) && isHeaderRow(state.doc.nodeAt(tablePos(state))!);

export const toggleHeaderRow: Command = inTable((tr, { tableStart, table }) => {
  setHeaderRow(tr, tableStart - 1, !isHeaderRow(table));
  return true;
});

/** The selected cells, or the one with the cursor. */
function selectedCells({ selection }: EditorState): { cell: Node; pos: number }[] {
  const cells: { cell: Node; pos: number }[] = [];
  if (selection instanceof CellSelection) {
    selection.forEachCell((cell, pos) => cells.push({ cell, pos }));
  } else {
    const $cell = cellAround(selection.$head);
    if ($cell) cells.push({ cell: $cell.nodeAfter!, pos: $cell.pos });
  }
  return cells;
}

/** Null removes the color. */
export const setCellColor =
  (color: HighlightColor | null): Command =>
  (state, dispatch) => {
    const cells = selectedCells(state);
    if (dispatch && cells.length) {
      const { tr } = state;
      for (const { cell, pos } of cells) {
        if (cell.attrs['background'] !== color) tr.setNodeAttribute(pos, 'background', color);
      }
      dispatch(tr.setStoredMarks(state.storedMarks).scrollIntoView());
    }
    return cells.length > 0;
  };

/** Undefined when the selected cells differ, and outside a table. */
export function cellColorOf(state: EditorState): unknown {
  const [first, ...others] = selectedCells(state).map(({ cell }) => cell.attrs['background']);
  return others.every((color) => color === first) ? first : undefined;
}

export type TablePart = 'row' | 'column' | 'table';

/**
 * Selects the whole row or column of a cell, or its whole table. Several rows or
 * columns that are already selected stay so when this is one of them, but not a whole
 * table.
 */
export const selectTablePart =
  (part: TablePart, cell: number): Command =>
  (state, dispatch) => {
    if (!cellAround(state.doc.resolve(cell + 1))) return false;
    const { tr } = state;
    const tableStart = state.doc.resolve(cell).start(1);
    repairTable(tr, tableStart - 1);
    const { doc, selection } = tr;
    const map = TableMap.get(doc.nodeAt(tableStart - 1)!);
    const $cell = doc.resolve(tr.mapping.map(cell));
    if (part === 'table') {
      const last = tableStart + map.map[map.map.length - 1];
      tr.setSelection(CellSelection.create(doc, tableStart + map.map[0], last));
    } else {
      const isWhole =
        selection instanceof CellSelection &&
        selection.isRowSelection() === (part === 'row') &&
        selection.isColSelection() === (part === 'column');
      const { left, top } = map.findCell($cell.pos - tableStart);
      const now = isWhole && selection.$headCell.start(1) === tableStart ? rectOf(tr) : null;
      const has =
        part === 'row'
          ? now && now.top <= top && top < now.bottom
          : now && now.left <= left && left < now.right;
      if (!has) {
        tr.setSelection(
          part === 'row' ? CellSelection.rowSelection($cell) : CellSelection.colSelection($cell),
        );
      }
    }
    dispatch?.(tr);
    return true;
  };

/** Parts of 100 a column gets wider or narrower in one step. */
const STEP = 5;

/** Makes the selected columns wider or narrower. The others share what is left. */
export const resizeTableColumns = (direction: 1 | -1): Command =>
  inTable((tr, { tableStart, table, map, left, right }) => {
    const shares = columnShares(table.attrs['widths'], map.width);
    const isSelected = (column: number) => column >= left && column < right;
    const others = shares.filter((_, column) => !isSelected(column));
    if (!others.length) return false;
    const total = others.reduce((sum, share) => sum + share, 0);
    const rest = (total - direction * STEP * (right - left)) / total;
    const next = shares.map((share, column) =>
      isSelected(column) ? share + direction * STEP : share * rest,
    );
    if (next.some((share, column) => share < Math.min(STEP, shares[column]))) return false;
    tr.setNodeAttribute(tableStart - 1, 'widths', columnShares(next, map.width));
    return true;
  });

/** Tab: selects what is in the next cell, as in Word. After the last cell comes a new row. */
export const nextCell: Command = (state, dispatch, view) =>
  goToNextCell(1)(state, dispatch, view) ||
  inTable((tr, rect) => {
    insertRow(tr, rect, rect.map.height, 0);
    return true;
  })(state, dispatch, view);

/** Shift+Tab. Also handled in the first cell, so that it never leaves the table. */
export const previousCell: Command = (state, dispatch, view) =>
  goToNextCell(-1)(state, dispatch, view) || isInTable(state);

/** Puts the cursor in an empty paragraph above or below the table. Makes one if needed. */
export const goBesideTable =
  (side: 'above' | 'below'): Command =>
  (state, dispatch) => {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const { tr, doc, schema } = state;
      const table = tablePos(state);
      const $edge = doc.resolve(side === 'above' ? table : table + doc.nodeAt(table)!.nodeSize);
      const beside = side === 'above' ? $edge.nodeBefore : $edge.nodeAfter;
      const isThere = beside?.type === schema.nodes['paragraph'] && !beside.content.size;
      if (!isThere) tr.insert($edge.pos, schema.nodes['paragraph'].create());
      const pos = isThere && side === 'above' ? $edge.pos - 1 : $edge.pos + 1;
      dispatch(tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView());
    }
    return true;
  };

/** An arrow key at the edge of a document that ends or begins with a table makes a paragraph there. */
export const leaveWithArrow =
  (arrow: 'up' | 'down' | 'left' | 'right'): Command =>
  (state, dispatch, view) => {
    const { $head, empty } = state.selection;
    if (!view || !empty || !isInTable(state)) return false;
    const forward = arrow === 'down' || arrow === 'right';
    // Up and down leave from any cell of the row. Depth 2 is the row, below it are its cells.
    const across = arrow === 'up' || arrow === 'down' ? 2 : -1;
    for (let depth = 0; depth < $head.depth; depth++) {
      const last = $head.node(depth).childCount - 1;
      if (depth !== across && $head.index(depth) !== (forward ? last : 0)) return false;
    }
    if (!view.endOfTextblock(arrow)) return false;
    return goBesideTable(forward ? 'below' : 'above')(state, dispatch, view);
  };

/** Backspace: a table that is selected as a whole goes away. Otherwise the cells are emptied. */
export const deleteWholeTable: Command = (state, dispatch, view) => {
  const { selection } = state;
  if (!(selection instanceof CellSelection)) return false;
  if (!selection.isRowSelection() || !selection.isColSelection()) return false;
  return deleteTable(state, dispatch, view);
};

/** Enter: selected cells keep what they hold. The cursor goes to the end of the last one. */
export const enterSelectedCells: Command = ({ selection, tr }, dispatch) => {
  if (!(selection instanceof CellSelection)) return false;
  const { $headCell } = selection;
  const $end = tr.doc.resolve($headCell.pos + $headCell.nodeAfter!.nodeSize - 1);
  dispatch?.(tr.setSelection(Selection.near($end, -1)).scrollIntoView());
  return true;
};

const ROWS = 3;
const COLUMNS = 3;

/** Puts a table with a header row in the place of an empty paragraph, or beside the block. */
export const insertTable: Command = (state, dispatch) => {
  const { schema, selection, tr } = state;
  const { $to, empty } = selection;
  const { table, table_row: row, table_cell: cell, paragraph } = schema.nodes;
  const block = $to.depth ? $to.node(1) : null;
  if (isInTable(state) || isTable(block) || selection instanceof CellSelection) return false;
  if (!dispatch) return true;

  const rows = Array.from({ length: ROWS }, (_, index) =>
    row.create(
      null,
      Array.from({ length: COLUMNS }, () =>
        cell.create({ header: index === 0 || null }, paragraph.create()),
      ),
    ),
  );
  const node = table.create(null, rows);
  let at = block ? $to.after(1) : $to.pos;
  if (block && $to.depth === 1 && empty && !block.content.size) {
    at = $to.before(1);
    tr.replaceWith(at, at + block.nodeSize, node);
  } else {
    if (block && $to.depth === 1 && empty && $to.parentOffset === 0) at = $to.before(1);
    tr.insert(at, node);
  }
  // Text can go on below it, also without arrow keys.
  const end = at + node.nodeSize;
  if (end === tr.doc.content.size) tr.insert(end, paragraph.create());
  // Into the row, the cell and its paragraph.
  dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 4)).scrollIntoView());
  return true;
};
