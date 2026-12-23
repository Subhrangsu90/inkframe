import { Schema } from 'prosemirror-model';
import { doc } from './nodes/doc';
import { paragraph } from './nodes/paragraph';
import { text } from './nodes/text';

/**
 * The document schema, shared by the editor and the server. Use this one
 * instance everywhere: ProseMirror compares node types by identity. The first
 * block listed is the one ProseMirror creates by default.
 */
export const schema = new Schema({
  nodes: { doc, paragraph, text },
});
