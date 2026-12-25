import { Fragment, NodeRange, type Attrs } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';
import { liftTarget } from 'prosemirror-transform';

/** The selected blocks of the innermost quote, callout and so on that holds the whole selection. */
export const blocksInside = (
  { schema, selection: { $from, $to } }: EditorState,
  name: string,
): NodeRange | null => $from.blockRange($to, ({ type }) => type === schema.nodes[name]);

/** Puts the selected blocks in a block that holds blocks, such as a quote, or takes them out of it. */
export const toggleWrap =
  (name: string, attrs: Attrs | null = null): Command =>
  (state, dispatch) => {
    const { tr, selection, schema } = state;
    const inside = blocksInside(state, name);
    if (inside) {
      const target = liftTarget(inside);
      if (target === null) return false;
      dispatch?.(tr.lift(inside, target).scrollIntoView());
      return true;
    }

    const type = schema.nodes[name];
    // Several items of a list can't be wrapped, but the list they are in can.
    const range = selection.$from.blockRange(
      selection.$to,
      (node) => node.type !== schema.nodes['list'],
    );
    if (!range) return false;
    const { parent, startIndex, endIndex, depth } = range;
    if (!parent.canReplaceWith(startIndex, endIndex, type)) return false;
    // A table has no place in it.
    if (!type.validContent(Fragment.from(parent.children.slice(startIndex, endIndex))))
      return false;
    if (!dispatch) return true;

    // Blocks of this type in the selection join the new one. From the last to the
    // first, so that the positions of those still to come stay right.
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
    dispatch(tr.wrap(new NodeRange($start, $end, depth), [{ type, attrs }]).scrollIntoView());
    return true;
  };
