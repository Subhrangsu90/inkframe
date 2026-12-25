import { toggleMark } from 'prosemirror-commands';
import type { Attrs, Mark, ResolvedPos } from 'prosemirror-model';
import type { Command, EditorState, Transaction } from 'prosemirror-state';

/** The formats that text typed next will have. */
export const marksAtCursor = ({ storedMarks, selection }: EditorState): readonly Mark[] =>
  storedMarks ?? selection.$from.marks();

/** Whether the selection has text, or a place for it, that can have this format. */
export const canHaveMark = (state: EditorState, name: string): boolean =>
  toggleMark(state.schema.marks[name])(state);

/** Gives the selected text, or what is typed next, a format with this value. Null removes it. */
export const setMark =
  (name: string, attrs: Attrs | null): Command =>
  (state, dispatch) => {
    if (!canHaveMark(state, name)) return false;
    if (dispatch) {
      const type = state.schema.marks[name];
      const { empty, ranges } = state.selection;
      const { tr } = state;
      if (empty) {
        if (attrs) tr.addStoredMark(type.create(attrs));
        else tr.removeStoredMark(type);
      }
      for (const { $from, $to } of empty ? [] : ranges) {
        if (attrs) tr.addMark($from.pos, $to.pos, type.create(attrs));
        else tr.removeMark($from.pos, $to.pos, type);
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

/** Calls `visit` for each piece of selected text, until it returns false. */
export function eachSelectedText(
  { doc, selection }: EditorState,
  visit: (marks: readonly Mark[], $start: ResolvedPos, from: number, to: number) => boolean | void,
): void {
  let more = true;
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!more || !node.isText) return more;
      const from = Math.max(pos, $from.pos);
      const to = Math.min(pos + node.nodeSize, $to.pos);
      if (from < to) more = visit(node.marks, doc.resolve(pos), from, to) !== false;
      return false;
    });
  }
}

/**
 * Reads what all the selected text has in common, or what text typed next will have.
 * Undefined when the text differs. Many buttons ask for one state, so it is remembered.
 */
export function sharedByText<T>(read: (marks: readonly Mark[], $text: ResolvedPos) => T) {
  const known = new WeakMap<EditorState, { value: T | undefined }>();
  const find = (state: EditorState): T | undefined => {
    let first: { value: T } | undefined;
    let same = true;
    if (!state.selection.empty) {
      eachSelectedText(state, (marks, $start) => {
        const value = read(marks, $start);
        first ??= { value };
        return (same = value === first.value);
      });
    }
    if (!same) return undefined;
    return first ? first.value : read(marksAtCursor(state), state.selection.$from);
  };
  return (state: EditorState): T | undefined => {
    let found = known.get(state);
    if (!found) known.set(state, (found = { value: find(state) }));
    return found.value;
  };
}

/** The value of one format, or null for text without it. */
export const sharedAttr = (name: string, attr: string) =>
  sharedByText((marks): unknown => marks.find((m) => m.type.name === name)?.attrs[attr] ?? null);

/**
 * For Enter: the new paragraph goes on in the same font, color and so on, as in Word.
 * Not after a heading, whose next paragraph is normal text, and not for code.
 */
export const keepingFormat =
  (split: Command): Command =>
  (state, dispatch, view) =>
    split(
      state,
      dispatch &&
        ((tr: Transaction) => {
          const marks = marksAtCursor(state).filter((mark) => !mark.type.spec.code);
          const before = state.selection.$from.parent;
          const { $from, empty } = tr.selection;
          const goesOn = empty && $from.parent.type === before.type && !$from.parent.content.size;
          if (goesOn && marks.length) tr.ensureMarks(marks);
          dispatch(tr);
        }),
      view,
    );
