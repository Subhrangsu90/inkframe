import { Schema } from 'prosemirror-model';
import { bold, code, italic, strike, underline } from './marks/formatting';
import { blockquote } from './nodes/blockquote';
import { divider } from './nodes/divider';
import { doc } from './nodes/doc';
import { hardBreak } from './nodes/hard-break';
import { heading } from './nodes/heading';
import { list, listItem } from './nodes/list';
import { paragraph } from './nodes/paragraph';
import { text } from './nodes/text';

export { HEADING_LEVELS, type HeadingLevel } from './nodes/heading';
export { LIST_KINDS, type ListKind } from './nodes/list';

/**
 * The document schema, shared by the editor and the server. Use this one
 * instance everywhere: ProseMirror compares node types by identity. The first
 * block listed is the one ProseMirror creates by default, and the first mark is
 * the outermost element.
 */
export const schema = new Schema({
  nodes: {
    doc,
    paragraph,
    heading,
    blockquote,
    divider,
    text,
    hard_break: hardBreak,
    list,
    list_item: listItem,
  },
  marks: { bold, italic, underline, strike, code },
});
