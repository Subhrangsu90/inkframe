import { wrappingInputRule } from 'prosemirror-inputrules';
import type { Command, EditorState } from 'prosemirror-state';
import { inEveryCell, toggleInCells } from '../../each-cell';
import { createExtension } from '../../extension';
import { blocksInside, toggleWrap } from '../../wrap-blocks';

const isInQuote = inEveryCell((state: EditorState) => blocksInside(state, 'blockquote') !== null);

/** Puts the selected blocks in a quote, or takes them out of it. */
export const toggleBlockquote: Command = toggleInCells(toggleWrap('blockquote'), isInQuote);

const icon = 'M17 5H3M21 12H8M21 19H8M3 12v7';

export const blockquote = createExtension({
  name: 'blockquote',
  inputRules: ({ nodes }) => [wrappingInputRule(/^>\s$/, nodes['blockquote'])],
  toolbar: [
    {
      name: 'blockquote',
      label: 'Quote',
      icon,
      group: 'paragraph',
      command: toggleBlockquote,
      isActive: isInQuote,
    },
  ],
  slashItems: [
    {
      name: 'blockquote',
      label: 'Quote',
      hint: 'Someone’s words',
      icon,
      keywords: ['blockquote', 'citation'],
      command: (state, dispatch) => !isInQuote(state) && toggleBlockquote(state, dispatch),
    },
  ],
});
