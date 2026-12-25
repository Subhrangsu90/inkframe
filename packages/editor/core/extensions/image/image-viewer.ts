import type { EditorView } from 'prosemirror-view';
import { createIcon } from '../../node-view-controls';

export const CLOSE = 'M18 6 6 18M6 6l12 12';

/**
 * Shows an image as large as the window, with its caption. The browser's own dialog
 * keeps the focus inside, closes with Esc, and gives the focus back.
 */
export function openImageViewer(view: EditorView, pos: number): void {
  const node = view.state.doc.nodeAt(pos);
  const block = view.nodeDOM(pos) as HTMLElement | null;
  const shown = block?.querySelector('img');
  if (node?.type.name !== 'image' || !shown?.src || block?.dataset['state'] !== 'ready') return;
  const { ownerDocument } = view.dom;

  const dialog = ownerDocument.createElement('dialog');
  dialog.className = 'nib-image-viewer';
  dialog.ariaLabel = 'Image';
  const image = ownerDocument.createElement('img');
  // The window opens at once, also when a large image takes longer to draw.
  image.decoding = 'async';
  image.src = shown.src;
  image.alt = shown.alt;
  const close = ownerDocument.createElement('button');
  close.type = 'button';
  close.ariaLabel = close.title = 'Close image';
  close.append(createIcon(dialog, CLOSE).svg);
  dialog.append(image);
  if (node.textContent) {
    const caption = ownerDocument.createElement('p');
    caption.textContent = node.textContent;
    dialog.append(caption);
  }
  // Last, so that a screen reader reads the image first. It is drawn at the top.
  dialog.append(close);

  const focused = ownerDocument.activeElement;
  dialog.addEventListener('click', ({ target }) => {
    if (target !== image) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (view.editable) view.focus();
    else (focused as HTMLElement | null)?.focus();
  });
  // Beside the text and not in it, or the editor would take it for a part of the document.
  (view.dom.parentElement ?? ownerDocument.body).append(dialog);
  dialog.showModal();
}
