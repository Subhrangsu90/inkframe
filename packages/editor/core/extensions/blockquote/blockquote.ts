import { lift } from 'prosemirror-commands';
import { wrappingInputRule } from 'prosemirror-inputrules';
import { NodeRange } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';
import { createExtension } from '../../extension';

/** Whether the whole selection is inside one quote. */
const isQuoted = ({ schema, selection: { $from, $to } }: EditorState): boolean => {
  for (let depth = $from.sharedDepth($to.pos); depth > 0; depth--) {
    if ($from.node(depth).type === schema.nodes['blockquote']) return true;
  }
  return false;
};

/** Puts the selected blocks in a quote, or takes them out of it. */
export const toggleBlockquote: Command = (state, dispatch) => {
  if (isQuoted(state)) return lift(state, dispatch);
  const type = state.schema.nodes['blockquote'];
  const { tr, selection } = state;
  const range = selection.$from.blockRange(selection.$to);
  if (!range) return false;
  const { parent, startIndex, endIndex, depth } = range;
  if (!parent.canReplaceWith(startIndex, endIndex, type)) return false;
  if (!dispatch) return true;

  // Quotes in the selection join the new one. From the last to the first, so that
  // the positions of those still to come stay right.
  let end = range.end;
  for (let index = endIndex - 1; index >= startIndex; index--) {
    const start = end - parent.child(index).nodeSize;
    if (parent.child(index).type === type) {
      const [$start, $end] = [tr.doc.resolve(start + 1), tr.doc.resolve(end - 1)];
      tr.lift(new NodeRange($start, $end, depth + 1), depth);
    }
    end = start;
  }
  const $start = tr.doc.resolve(range.start);
  const $end = tr.doc.resolve(tr.mapping.map(range.end));
  dispatch(tr.wrap(new NodeRange($start, $end, depth), [{ type }]).scrollIntoView());
  return true;
};

export const blockquote = createExtension({
  name: 'blockquote',
  inputRules: ({ nodes }) => [wrappingInputRule(/^>\s$/, nodes['blockquote'])],
  toolbar: [
    {
      name: 'blockquote',
      label: 'Quote',
      icon: 'M17 5H3M21 12H8M21 19H8M3 12v7',
      group: 'paragraph',
      command: toggleBlockquote,
      isActive: isQuoted,
    },
  ],
});
