import type { Node } from 'prosemirror-model';
import type { NodeViewConstructor } from 'prosemirror-view';

/**
 * An item with a checkbox. Styles show it in task lists only: ProseMirror keeps
 * the items when the kind of their list changes.
 *
 * Tab skips the checkbox, as a long list would have hundreds of stops. With the
 * keyboard, Ctrl+Enter checks the item the cursor is in.
 */
export const listItemView: NodeViewConstructor = (item, view, getPos) => {
  const { ownerDocument } = view.dom;
  const dom = ownerDocument.createElement('li');
  const checkbox = ownerDocument.createElement('input');
  const contentDOM = ownerDocument.createElement('div');
  checkbox.type = 'checkbox';
  checkbox.tabIndex = -1;
  checkbox.contentEditable = 'false';
  dom.append(checkbox, contentDOM);

  const show = (node: Node) => {
    checkbox.checked = node.attrs['checked'];
    const name = node.firstChild?.textContent.trim() || 'Empty task';
    if (checkbox.ariaLabel !== name) checkbox.ariaLabel = name;
  };
  show(item);

  // The cursor stays where it is, and phones don't open the keyboard.
  checkbox.addEventListener('mousedown', (event) => event.preventDefault());
  checkbox.addEventListener('click', (event) => {
    if (!view.editable) event.preventDefault();
  });
  checkbox.addEventListener('change', () => {
    const pos = getPos();
    if (pos === undefined) return;
    view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', checkbox.checked));
  });

  return {
    dom,
    contentDOM,
    update(node) {
      if (node.type !== item.type) return false;
      show(node);
      return true;
    },
    stopEvent: (event) => event.target === checkbox,
    ignoreMutation: (mutation) =>
      mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
  };
};
