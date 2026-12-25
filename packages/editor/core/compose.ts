import { EditorState, type Command, type Transaction } from 'prosemirror-state';

/** Runs a command on what a transaction has made so far, and adds the result to it. */
export function runOn(tr: Transaction, command: Command): boolean {
  const state = EditorState.create({ doc: tr.doc, selection: tr.selection });
  return command(state, (more) => {
    for (const step of more.steps) tr.step(step);
    tr.setSelection(more.selection.getBookmark().resolve(tr.doc));
  });
}
