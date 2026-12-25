import type { NodeSpec } from 'prosemirror-model';
import { blockFormat, readBlockFormat, writeBlockFormat } from './block-format';

export const paragraph: NodeSpec = {
  group: 'block',
  content: 'inline*',
  attrs: blockFormat,
  parseDOM: [{ tag: 'p', getAttrs: readBlockFormat }],
  toDOM: ({ attrs }) => ['p', writeBlockFormat(attrs), 0],
};
