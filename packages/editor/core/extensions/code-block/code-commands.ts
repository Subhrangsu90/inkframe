import { toCodeLanguage } from '@nib0-ui/model';
import { exitCode } from 'prosemirror-commands';
import type { Node } from 'prosemirror-model';
import { Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import { hasOnlyCode, setBlock } from '../../block-state';
import { toggleInCells } from '../../each-cell';

const textOf = (block: Node): string =>
  block.textBetween(0, block.content.size, null, (leaf) =>
    leaf.type.name === 'hard_break' ? '\n' : '',
  );

/** Makes the selected paragraphs one block of code, with a line for each. Code becomes normal text. */
const toggleCode: Command = (state, dispatch, view) => {
  if (hasOnlyCode(state)) return setBlock('paragraph')(state, dispatch, view);
  const { schema, selection, tr } = state;
  const range = selection.$from.blockRange(selection.$to);
  if (!range) return false;
  const { parent, startIndex, endIndex } = range;
  const blocks = parent.children.slice(startIndex, endIndex);
  if (!blocks.every(({ isTextblock }) => isTextblock)) return false;
  if (blocks.length === 1) return setBlock('code_block')(state, dispatch, view);

  const type = schema.nodes['code_block'];
  if (!parent.canReplaceWith(startIndex, endIndex, type)) return false;
  if (dispatch) {
    const text = blocks.map(textOf).join('\n');
    const start = range.start + 1;
    tr.replaceWith(range.start, range.end, type.create(null, text ? schema.text(text) : null));
    tr.setSelection(TextSelection.create(tr.doc, start, start + text.length));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

export const toggleCodeBlock: Command = toggleInCells(toggleCode, hasOnlyCode);

/** The block of code that holds the whole selection, and the selected part of its text. */
function selectedCode({ selection: { $from, $to } }: EditorState) {
  if (!$from.parent.type.spec.code || !$from.sameParent($to)) return null;
  const start = $from.start();
  return { text: $from.parent.textContent, start, from: $from.pos - start, to: $to.pos - start };
}

/** Three Enters at the end leave the block, which also works on a phone. */
const leaveWithEnter: Command = (state, dispatch) => {
  const code = selectedCode(state);
  if (!code || code.from < code.text.length) return false;
  const empty = /\n[ \t]*\n[ \t]*$/.exec(code.text);
  if (!empty) return false;
  return exitCode(
    state,
    dispatch &&
      ((tr) => dispatch(tr.delete(code.start + empty.index, code.start + code.text.length))),
  );
};

/** A new line begins below the first letter of the line before. */
const newLine: Command = (state, dispatch) => {
  const code = selectedCode(state);
  if (!code) return false;
  const line = code.text.slice(code.text.lastIndexOf('\n', code.from - 1) + 1, code.from);
  const space = /^[ \t]*/.exec(line)![0];
  dispatch?.(state.tr.insertText(`\n${space}`).scrollIntoView());
  return true;
};

export const enterInCode: Command = (state, dispatch, view) =>
  leaveWithEnter(state, dispatch, view) || newLine(state, dispatch, view);
export const newLineInCode = newLine;

/** Two spaces, or a tab in code that already uses tabs. */
const stepOf = (text: string) => (/^\t/m.test(text) ? '\t' : '  ');

/** Where each selected line starts, from the last to the first. */
function selectedLines({ text, from, to }: { text: string; from: number; to: number }): number[] {
  const starts: number[] = [];
  let at = to;
  do {
    const start = at === 0 ? 0 : text.lastIndexOf('\n', at - 1) + 1;
    // A selection that ends before the first letter of a line doesn't have that line.
    if (start !== to || from === to) starts.push(start);
    at = start - 1;
  } while (at >= from);
  return starts;
}

/** Tab: moves the selected lines to the right, or adds space at the cursor. */
export const indentCode: Command = (state, dispatch) => {
  const code = selectedCode(state);
  if (!code) return false;
  if (dispatch) {
    const { text, start, from, to } = code;
    const { tr } = state;
    if (!text.slice(from, to).includes('\n')) {
      tr.insertText(stepOf(text));
    } else {
      for (const line of selectedLines(code)) {
        if (text[line] !== '\n') tr.insertText(stepOf(text), start + line);
      }
    }
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** Shift+Tab. Also handled when there is nothing to move, so that it never leaves the code. */
export const outdentCode: Command = (state, dispatch) => {
  const code = selectedCode(state);
  if (!code) return false;
  if (dispatch) {
    const { tr } = state;
    for (const line of selectedLines(code)) {
      const [space] = /^(?:\t| {0,2})/.exec(code.text.slice(line, line + 2))!;
      if (space) tr.delete(code.start + line, code.start + line + space.length);
    }
    if (tr.docChanged) dispatch(tr.scrollIntoView());
  }
  return true;
};

/** Backspace at the start of code makes it normal text, and never joins it to the text above. */
export const leaveWithBackspace: Command = (state, dispatch, view) => {
  const code = selectedCode(state);
  if (!code || code.to > 0) return false;
  return setBlock('paragraph')(state, dispatch, view);
};

/** An arrow key at the edge of a document that ends or begins with code makes a paragraph there. */
export const leaveWithArrow =
  (dir: -1 | 1): Command =>
  (state, dispatch, view) => {
    const code = selectedCode(state);
    if (!code || code.from !== code.to || code.from !== (dir > 0 ? code.text.length : 0)) {
      return false;
    }
    const { $from } = state.selection;
    const edge = state.doc.resolve(dir > 0 ? $from.after() : $from.before());
    if (Selection.findFrom(edge, dir)) return false;
    if (dir > 0) return exitCode(state, dispatch, view);
    const { paragraph } = state.schema.nodes;
    const index = edge.index();
    if (!edge.parent.canReplaceWith(index, index, paragraph)) return false;
    if (dispatch) {
      const tr = state.tr.insert(edge.pos, paragraph.create());
      dispatch(tr.setSelection(TextSelection.create(tr.doc, edge.pos + 1)).scrollIntoView());
    }
    return true;
  };

/** Enter after "```ts" in a paragraph. A space does the same, with an input rule. */
export const startWithEnter: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (!empty || parent.type !== state.schema.nodes['paragraph']) return false;
  if ($from.parentOffset < parent.content.size) return false;
  const language = /^```([\w+#-]*)$/.exec(textOf(parent))?.[1];
  if (language === undefined) return false;
  const attrs = { language: toCodeLanguage(language) };
  return setBlock('code_block', attrs)(
    state,
    dispatch && ((tr) => dispatch(tr.delete($from.start(), $from.pos))),
    view,
  );
};
