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

const SLASH_HEADINGS = [
  { level: 1, hint: 'Large section heading', icon: 'M17 12l3-2v8' },
  { level: 2, hint: 'Medium section heading', icon: 'M21 18h-4c0-4 4-3 4-6 0-1.5-2-2.5-4-1' },
  {
    level: 3,
    hint: 'Small section heading',
    icon: 'M17.5 10.5c1.7-1 3.5 0 3.5 1.5a2 2 0 0 1-2 2M17 17.5c2 1.5 4 .3 4-1.5a2 2 0 0 0-2-2',
  },
] as const;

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
  slashItems: SLASH_HEADINGS.map(({ level, hint, icon }) => ({
    name: `heading-${level}`,
    label: `Heading ${level}`,
    hint,
    icon: `M4 12h8M4 18V6M12 18V6${icon}`,
    keywords: [`h${level}`, 'title'],
    command: setHeading(level),
  })),
});
