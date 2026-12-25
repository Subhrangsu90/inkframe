import { wrappingInputRule } from 'prosemirror-inputrules';
import { NodeRange } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';
import { liftTarget } from 'prosemirror-transform';
import { createExtension } from '../../extension';

/** The selected blocks of the innermost quote that holds the whole selection. */
const quotedBlocks = ({ schema, selection: { $from, $to } }: EditorState): NodeRange | null =>
  $from.blockRange($to, ({ type }) => type === schema.nodes['blockquote']);

/** Puts the selected blocks in a quote, or takes them out of it. */
export const toggleBlockquote: Command = (state, dispatch) => {
  const { tr, selection, schema } = state;
  const quoted = quotedBlocks(state);
  if (quoted) {
    const target = liftTarget(quoted);
    if (target === null) return false;
    dispatch?.(tr.lift(quoted, target).scrollIntoView());
    return true;
  }

  const type = schema.nodes['blockquote'];
  // Several items of a list can't be in a quote, but the list they are in can.
  const range = selection.$from.blockRange(
    selection.$to,
    (node) => node.type !== schema.nodes['list'],
  );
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
      isActive: (state) => quotedBlocks(state) !== null,
    },
  ],
  slashItems: [
    {
      name: 'blockquote',
      label: 'Quote',
      hint: 'Someone’s words',
      icon,
      keywords: ['blockquote', 'citation'],
      command: (state, dispatch) => !quotedBlocks(state) && toggleBlockquote(state, dispatch),
    },
  ],
});
