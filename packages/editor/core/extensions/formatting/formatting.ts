import { toggleMark } from 'prosemirror-commands';
import { InputRule } from 'prosemirror-inputrules';
import type { MarkType, Schema } from 'prosemirror-model';
import type { Command } from 'prosemirror-state';
import { createExtension } from '../../extension';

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
  inputRules: rule(/(?<!\*)\*\*(?![\s*])([^*]*[^\s*])\*\*$/, '**', 'bold'),
});
export const italic = createExtension({
  name: 'italic',
  shortcuts: { 'Mod-i': toggleItalic },
  // Not inside a word, so snake_case_names stay as they are.
  inputRules: rule(/(?<![\p{L}\p{N}_])_(?![\s_])([^_]*[^\s_])_$/u, '_', 'italic'),
});
export const underline = createExtension({
  name: 'underline',
  shortcuts: { 'Mod-u': toggleUnderline },
});
export const strike = createExtension({
  name: 'strike',
  shortcuts: { 'Mod-Shift-s': toggleStrike },
  inputRules: rule(/(?<!~)~~(?![\s~])([^~]*[^\s~])~~$/, '~~', 'strike'),
});
export const code = createExtension({
  name: 'code',
  shortcuts: { 'Mod-Shift-m': toggleCode },
  inputRules: rule(/(?<!`)`(?![\s`])([^`]*[^\s`])`$/, '`', 'code'),
});
