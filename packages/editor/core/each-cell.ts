import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { CellSelection } from 'prosemirror-tables';
import { runOn } from './compose';

/** One state for each selected cell of a table, or only this state. */
const statesOf = (state: EditorState): EditorState[] => {
  const { doc, selection } = state;
  if (!(selection instanceof CellSelection)) return [state];
  return selection.ranges.map(({ $from, $to }) =>
    EditorState.create({ doc, selection: TextSelection.between($from, $to) }),
  );
};

/** For a command that looks at one range of blocks: whether it is on in every selected cell. */
export const inEveryCell =
  (isActive: (state: EditorState) => boolean) =>
  (state: EditorState): boolean =>
    statesOf(state).every(isActive);

/** Switches something on in each selected cell, or off when every cell has it. */
export const toggleInCells =
  (toggle: Command, isActive: (state: EditorState) => boolean): Command =>
  (state, dispatch, view) => {
    const { selection, tr } = state;
    if (!(selection instanceof CellSelection)) return toggle(state, dispatch, view);
    const states = statesOf(state);
    const all = states.every(isActive);
    let applies = false;
    // From the last to the first, so that the positions of those still to come stay right.
    const ranges = [...selection.ranges].sort((a, b) => b.$from.pos - a.$from.pos);
    for (const { $from, $to } of ranges) {
      tr.setSelection(TextSelection.between(tr.doc.resolve($from.pos), tr.doc.resolve($to.pos)));
      const cell = EditorState.create({ doc: tr.doc, selection: tr.selection });
      if (isActive(cell) === all && runOn(tr, toggle)) applies = true;
    }
    if (!applies) return false;
    const [anchor, head] = [selection.$anchorCell.pos, selection.$headCell.pos];
    // The start of a cell doesn't move when what is in it changes.
    const cellAt = (pos: number) => tr.doc.resolve(tr.mapping.map(pos, -1));
    tr.setSelection(new CellSelection(cellAt(anchor), cellAt(head)));
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** For a command that would empty the selected cells first. */
export const outsideCells =
  (command: Command): Command =>
  (state, dispatch, view) =>
    !(state.selection instanceof CellSelection) && command(state, dispatch, view);
