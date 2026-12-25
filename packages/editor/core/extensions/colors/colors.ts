import { HIGHLIGHT_COLORS, TEXT_COLORS, type HighlightColor, type TextColor } from '@nib0-ui/model';
import type { Command, EditorState } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { setMark, sharedAttr, sharedByText } from '../../text-style';

/** Null for the automatic color, which follows the theme. */
export const setTextColor = (color: TextColor | null): Command =>
  setMark('text_color', color && { color });
export const setHighlight = (color: HighlightColor | null): Command =>
  setMark('highlight', color && { color });

const textColorOf = sharedAttr('text_color', 'color');
const highlightOf = sharedAttr('highlight', 'color');

const isHighlighted = sharedByText((marks) => marks.some(({ type }) => type.name === 'highlight'));

/** Removes it only when all the selected text has one, in any color. */
export const toggleHighlight: Command = (state, dispatch, view) =>
  setHighlight(isHighlighted(state) ? null : 'yellow')(state, dispatch, view);

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const colorLabel = (name: string) =>
  name.endsWith('-deep') ? `Dark ${name.slice(0, -5)}` : capital(name);

/** Five in a row, with the dark tone of each hue below it. */
const inRows = [0, 10, 5, 15].flatMap((start) => TEXT_COLORS.slice(start, start + 5));

const option = <T extends string>(
  color: T | null,
  label: string,
  swatch: string | undefined,
  set: (color: T | null) => Command,
  current: (state: EditorState) => unknown,
) => ({
  name: color ?? 'none',
  label,
  swatch,
  command: set(color),
  isActive: (state: EditorState) => current(state) === color,
});

export const textColor = createExtension({
  name: 'text_color',
  toolbar: [
    {
      name: 'text-color',
      label: 'Text color',
      icon: 'M4 20h16M6 16l6-12 6 12M8 12h8',
      group: 'marks',
      columns: 5,
      options: [
        option<TextColor>(null, 'Automatic', undefined, setTextColor, textColorOf),
        ...inRows.map((color) =>
          option(color, colorLabel(color), `var(--nib-ink-${color})`, setTextColor, textColorOf),
        ),
      ],
    },
  ],
});

export const highlight = createExtension({
  name: 'highlight',
  shortcuts: { 'Mod-Alt-h': toggleHighlight },
  toolbar: [
    {
      name: 'highlight',
      label: 'Highlight',
      icon: 'M9 11l-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4',
      group: 'marks',
      shortcut: 'Mod-Alt-h',
      columns: 4,
      options: [
        option<HighlightColor>(null, 'No highlight', undefined, setHighlight, highlightOf),
        ...HIGHLIGHT_COLORS.map((color) =>
          option(color, capital(color), `var(--nib-highlight-${color})`, setHighlight, highlightOf),
        ),
      ],
    },
  ],
});
