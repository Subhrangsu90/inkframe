import type { NodeSpec } from 'prosemirror-model';

/** A new line inside a paragraph. */
export const hardBreak: NodeSpec = {
  group: 'inline',
  inline: true,
  selectable: false,
  leafText: () => '\n',
  // A block that becomes code gets a line break in its text instead, and the other way round.
  linebreakReplacement: true,
  parseDOM: [{ tag: 'br' }],
  toDOM: () => ['br'],
};
