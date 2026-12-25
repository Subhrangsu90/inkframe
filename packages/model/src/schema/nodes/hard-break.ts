import type { NodeSpec } from 'prosemirror-model';

/** A new line inside a paragraph. */
export const hardBreak: NodeSpec = {
  group: 'inline',
  inline: true,
  selectable: false,
  leafText: () => '\n',
  parseDOM: [{ tag: 'br' }],
  toDOM: () => ['br'],
};
