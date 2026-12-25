import { HEADING_LEVELS, type HeadingLevel } from '@nib0-ui/model';
import { setBlockType } from 'prosemirror-commands';
import { textblockTypeInputRule } from 'prosemirror-inputrules';
import { TextSelection, type Command } from 'prosemirror-state';
import { hasOnlyBlocks } from '../../block-state';
import { createExtension } from '../../extension';

export const setParagraph: Command = (state, dispatch) =>
  setBlockType(state.schema.nodes['paragraph'])(state, dispatch);

export const setHeading =
  (level: HeadingLevel): Command =>
  (state, dispatch) =>
    setBlockType(state.schema.nodes['heading'], { level })(state, dispatch);

/** Backspace in a heading that has no text to join: it is empty, or the first block. */
const leaveHeading: Command = (state, dispatch) => {
  const { selection, schema } = state;
  if (!(selection instanceof TextSelection) || !selection.$cursor) return false;
  const { parent, parentOffset, depth } = selection.$cursor;
  if (parent.type !== schema.nodes['heading'] || parentOffset > 0) return false;
  if (parent.content.size > 0 && selection.$cursor.index(depth - 1) > 0) return false;
  return setParagraph(state, dispatch);
};

const headings = HEADING_LEVELS.map((level) => ({
  name: `heading-${level}`,
  label: `Heading ${level}`,
  shortcut: `Mod-Alt-${level}`,
  command: setHeading(level),
  isActive: hasOnlyBlocks('heading', { level }),
}));

export const heading = createExtension({
  name: 'heading',
  shortcuts: {
    'Mod-Alt-0': setParagraph,
    ...Object.fromEntries(headings.map(({ shortcut, command }) => [shortcut, command])),
    Backspace: leaveHeading,
  },
  inputRules: ({ nodes }) => [
    textblockTypeInputRule(/^(#{1,6})\s$/, nodes['heading'], ([, signs]) => ({
      level: signs.length,
    })),
  ],
  toolbar: [
    {
      name: 'style',
      label: 'Style',
      group: 'style',
      options: [
        {
          name: 'normal',
          label: 'Normal',
          shortcut: 'Mod-Alt-0',
          command: setParagraph,
          isActive: hasOnlyBlocks('paragraph'),
        },
        ...headings,
      ],
    },
  ],
});
