import { Schema } from 'prosemirror-model';
import { bold, code, italic, strike, underline } from './marks/formatting';
import { doc } from './nodes/doc';
import { paragraph } from './nodes/paragraph';
import { text } from './nodes/text';

/**
 * The document schema, shared by the editor and the server. Use this one
 * instance everywhere: ProseMirror compares node types by identity. The first
 * block listed is the one ProseMirror creates by default, and the first mark is
 * the outermost element.
 */
export const schema = new Schema({
  nodes: { doc, paragraph, text },
  marks: { bold, italic, underline, strike, code },
});
