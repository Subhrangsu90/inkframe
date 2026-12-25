import type { EditorView } from 'prosemirror-view';

const NAME = 'nib-selection';

/**
 * Browsers stop drawing the selection when a field takes the focus. This keeps the
 * text it will change visible. Returns what removes it. Browsers without the CSS
 * Custom Highlight API just don't draw it.
 */
export function showSelection(view: EditorView): () => void {
  const { from, to, empty } = view.state.selection;
  if (empty || typeof Highlight === 'undefined' || !CSS.highlights) return () => undefined;
  const range = view.dom.ownerDocument.createRange();
  const start = view.domAtPos(from, 1);
  const end = view.domAtPos(to, -1);
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  const drawn = new Highlight(range);
  CSS.highlights.set(NAME, drawn);
  return () => {
    // Another field may have replaced it.
    if (CSS.highlights.get(NAME) === drawn) CSS.highlights.delete(NAME);
  };
}
