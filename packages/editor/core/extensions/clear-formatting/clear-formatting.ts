import type { Mark } from 'prosemirror-model';
import type { Command } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { eachSelectedText, marksAtCursor } from '../../text-style';

/** A link says where text leads, not how it looks, so it stays. */
const isFormat = (mark: Mark) => mark.type.name !== 'link';

/** Makes the selected text, or what is typed next, look like the text of its block. */
export const clearFormatting: Command = (state, dispatch) => {
  const { tr } = state;
  let found = false;
  if (state.selection.empty) {
    const marks = marksAtCursor(state);
    found = marks.some(isFormat);
    tr.setStoredMarks(marks.filter((mark) => !isFormat(mark)));
  } else {
    eachSelectedText(state, (marks, _start, from, to) => {
      for (const mark of marks.filter(isFormat)) {
        found = true;
        tr.removeMark(from, to, mark);
      }
      return !!dispatch || !found;
    });
  }
  if (!found) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};

export const clearFormats = createExtension({
  name: 'clear_formatting',
  shortcuts: { 'Mod-\\': clearFormatting },
  toolbar: [
    {
      name: 'clear-formatting',
      label: 'Clear formatting',
      icon: 'M4 7V4h16v3M5 20h6M13 4 8 20M15 15l5 5M20 15l-5 5',
      group: 'moreMarks',
      shortcut: 'Mod-\\',
      command: clearFormatting,
    },
  ],
});
