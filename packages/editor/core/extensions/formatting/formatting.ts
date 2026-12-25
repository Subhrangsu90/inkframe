import { toggleMark } from 'prosemirror-commands';
import { InputRule } from 'prosemirror-inputrules';
import type { MarkType, Schema } from 'prosemirror-model';
import type { Command, EditorState, Transaction } from 'prosemirror-state';
import { createExtension } from '../../extension';
import type { ToolbarButton, ToolbarGroup } from '../../toolbar-button';

/** Removes the format only when all the selected text has it, as in Word and Google Docs. */
const toggle =
  (name: string): Command =>
  (state, dispatch, view) =>
    toggleMark(state.schema.marks[name], null, { removeWhenPresent: false })(state, dispatch, view);

export const toggleBold = toggle('bold');
export const toggleItalic = toggle('italic');
export const toggleUnderline = toggle('underline');
export const toggleStrike = toggle('strike');
export const toggleCode = toggle('code');
export const toggleSmall = toggle('small');

/** Text is raised or lowered, never both. */
const toggleScript =
  (name: string, other: string): Command =>
  (state, dispatch, view) =>
    toggle(name)(
      state,
      dispatch &&
        ((tr: Transaction) => {
          const type = state.schema.marks[other];
          const { empty, ranges } = state.selection;
          if (empty) tr.removeStoredMark(type);
          else for (const { $from, $to } of ranges) tr.removeMark($from.pos, $to.pos, type);
          dispatch(tr);
        }),
      view,
    );
export const toggleSubscript = toggleScript('subscript', 'superscript');
export const toggleSuperscript = toggleScript('superscript', 'subscript');

/**
 * Whether the toggle would remove the format: all the selected text has it. Like
 * `toggleMark`, this ignores spaces that don't have it.
 */
const isActive = (name: string) => (state: EditorState) => {
  const type = state.schema.marks[name];
  const { empty, ranges, $from } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks ?? $from.marks());
  let some = false;
  let all = true;
  for (const { $from, $to } of ranges) {
    state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!all) return false;
      if (!node.isText) return true;
      const text = node.text!.slice(Math.max(0, $from.pos - pos), $to.pos - pos);
      if (type.isInSet(node.marks)) some = true;
      else if (text.trim()) all = false;
      return false;
    });
  }
  return some && all;
};

const button = (
  name: string,
  label: string,
  shortcut: string,
  icon: string,
  command = toggle(name),
  group: ToolbarGroup = 'marks',
): readonly ToolbarButton[] => [
  { name, label, icon, group, shortcut, command, isActive: isActive(name) },
];

/**
 * Formats text when its closing characters are typed. `pattern` matches the text
 * with `around` on both sides, and captures the text.
 */
const markRule = (pattern: RegExp, around: string, type: MarkType) =>
  new InputRule(
    pattern,
    (state, match, start, end) => {
      const from = start + around.length;
      const to = from + match[1].length;
      // The format of the closing characters, so it doesn't spread to what is typed next.
      const next = state.storedMarks ?? state.selection.$from.marks();
      return state.tr
        .delete(to, end)
        .delete(start, from)
        .addMark(start, start + match[1].length, type.create())
        .setStoredMarks(type.removeFromSet(next));
    },
    { inCodeMark: false },
  );
const rule = (pattern: RegExp, around: string, name: string) => (schema: Schema) => [
  markRule(pattern, around, schema.marks[name]),
];

// The text between the characters neither begins nor ends with a space.
export const bold = createExtension({
  name: 'bold',
  shortcuts: { 'Mod-b': toggleBold },
  toolbar: button(
    'bold',
    'Bold',
    'Mod-b',
    'M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8',
  ),
  inputRules: rule(/(?<!\*)\*\*(?![\s*])([^*]*[^\s*])\*\*$/, '**', 'bold'),
});
export const italic = createExtension({
  name: 'italic',
  shortcuts: { 'Mod-i': toggleItalic },
  toolbar: button('italic', 'Italic', 'Mod-i', 'M19 4h-9M14 20H5M15 4 9 20'),
  // Not inside a word, so snake_case_names stay as they are.
  inputRules: rule(/(?<![\p{L}\p{N}_])_(?![\s_])([^_]*[^\s_])_$/u, '_', 'italic'),
});
export const underline = createExtension({
  name: 'underline',
  shortcuts: { 'Mod-u': toggleUnderline },
  toolbar: button('underline', 'Underline', 'Mod-u', 'M6 4v6a6 6 0 0 0 12 0V4M4 20h16'),
});
export const strike = createExtension({
  name: 'strike',
  shortcuts: { 'Mod-Shift-s': toggleStrike },
  toolbar: button(
    'strike',
    'Strikethrough',
    'Mod-Shift-s',
    'M16 4H9a3 3 0 0 0-2.83 4M14 12a4 4 0 0 1 0 8H6M4 12h16',
  ),
  inputRules: rule(/(?<!~)~~(?![\s~])([^~]*[^\s~])~~$/, '~~', 'strike'),
});
export const code = createExtension({
  name: 'code',
  shortcuts: { 'Mod-Shift-m': toggleCode },
  toolbar: button('code', 'Inline code', 'Mod-Shift-m', 'M16 18l6-6-6-6M8 6l-6 6 6 6'),
  inputRules: rule(/(?<!`)`(?![\s`])([^`]*[^\s`])`$/, '`', 'code'),
});
export const small = createExtension({
  name: 'small',
  shortcuts: { 'Mod-Alt-7': toggleSmall },
  toolbar: button(
    'small',
    'Small text',
    'Mod-Alt-7',
    'M14 12l4 4 4-4M18 16V7M2 16l4.04-9.69a.5.5 0 0 1 .92 0L11 16M3.3 13h6.4',
    toggleSmall,
    'moreMarks',
  ),
});
// One word with a letter or a digit in it, so "~5 to ~6" and "^_^" stay as they are.
export const subscript = createExtension({
  name: 'subscript',
  shortcuts: { 'Mod-Shift-,': toggleSubscript },
  toolbar: button(
    'subscript',
    'Subscript',
    'Mod-Shift-,',
    'M4 5l8 8M12 5l-8 8M20 19h-4c0-1.5.44-2 1.5-2.5S20 15.33 20 14c0-.47-.17-.93-.48-1.29a2.11 2.11 0 0 0-2.62-.44c-.42.24-.74.62-.9 1.07',
    toggleSubscript,
    'moreMarks',
  ),
  inputRules: rule(/(?<!~)~(?=[^~]*[\p{L}\p{N}])([^~\s]+)~$/u, '~', 'subscript'),
});
export const superscript = createExtension({
  name: 'superscript',
  shortcuts: { 'Mod-Shift-.': toggleSuperscript },
  toolbar: button(
    'superscript',
    'Superscript',
    'Mod-Shift-.',
    'M4 19l8-8M12 19l-8-8M20 12h-4c0-1.5.44-2 1.5-2.5S20 8.33 20 7c0-.47-.17-.93-.48-1.29a2.11 2.11 0 0 0-2.62-.44c-.42.24-.74.62-.9 1.07',
    toggleSuperscript,
    'moreMarks',
  ),
  inputRules: rule(/(?<!\^)\^(?=[^^]*[\p{L}\p{N}])([^^\s]+)\^$/u, '^', 'superscript'),
});
