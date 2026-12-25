import type { NodeSpec } from 'prosemirror-model';

export const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

export const heading: NodeSpec = {
  group: 'block',
  content: 'inline*',
  // Pasting over all of a heading's text keeps the heading.
  defining: true,
  attrs: {
    level: {
      // The Yjs binding deletes a block with a missing attribute that has no default.
      default: 1,
      validate: (level) => {
        if (!HEADING_LEVELS.includes(level)) throw new RangeError('Unknown heading level.');
      },
    },
  },
  parseDOM: HEADING_LEVELS.map((level) => ({ tag: `h${level}`, attrs: { level } })),
  toDOM: ({ attrs }) => [`h${attrs['level']}`, 0],
};
