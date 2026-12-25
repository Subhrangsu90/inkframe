import type { Attrs } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';

/** Whether every paragraph, heading and so on in the selection is of this kind. */
export const hasOnlyBlocks =
  (name: string, attrs: Attrs | null = null) =>
  ({ doc, schema, selection }: EditorState): boolean => {
    let some = false;
    let all = true;
    for (const { $from, $to } of selection.ranges) {
      doc.nodesBetween($from.pos, $to.pos, (node) => {
        if (!all || !node.isTextblock) return all;
        if (node.hasMarkup(schema.nodes[name], attrs)) some = true;
        else all = false;
        return false;
      });
    }
    return some && all;
  };
