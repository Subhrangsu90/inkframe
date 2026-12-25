import type { Command } from 'prosemirror-state';
import { createExtension } from '../../extension';

/** Starts a new line in the same paragraph. */
export const insertHardBreak: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false;
  if (dispatch) {
    // The break itself has no format: Yjs keeps formats for text only.
    const marks = state.storedMarks ?? $from.marks();
    const tr = state.tr.replaceSelectionWith(state.schema.nodes['hard_break'].create(), false);
    dispatch(tr.ensureMarks(marks).scrollIntoView());
  }
  return true;
};

export const hardBreak = createExtension({
  name: 'hard_break',
  shortcuts: { 'Shift-Enter': insertHardBreak },
});
