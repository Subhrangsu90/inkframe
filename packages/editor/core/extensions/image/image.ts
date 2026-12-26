import { toImageId } from '@nib0-ui/model';
import { dropCursor } from 'prosemirror-dropcursor';
import type { Fragment, Node } from 'prosemirror-model';
import { NodeSelection, Plugin } from 'prosemirror-state';
import { createExtension, type EditorExtension } from '../../extension';
import {
  addImage,
  backspaceInCaption,
  canAddImage,
  deleteInCaption,
  findDropPlace,
  goToImage,
  insertImages,
  leaveCaption,
} from './image-commands';
import { imagesKey, type ImagesState } from './image-state';
import type { ImageStore } from './image-store';
import { ImageUploads } from './image-uploads';
import { imageView } from './image-view';
import { openImageViewer } from './image-viewer';
import { PastedImages } from './pasted-images';

export interface ImagesOptions {
  /**
   * Called when the store doesn't have all images of this document yet, so that closing
   * the page can lose them. `failed` when at least one waits for the person, and null
   * when the store has all.
   */
  readonly onUnfinished?: (state: 'sending' | 'failed' | null) => void;
}

const icon =
  'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0M21 15l-3.09-3.09a2 2 0 0 0-2.82 0L6 21';

/** The files in what is pasted, unless there is text too: Office adds a picture of the text. */
function pastedFiles({ clipboardData: data }: ClipboardEvent): File[] {
  if (!data?.files.length || data.getData('text/plain').trim()) return [];
  const html = new DOMParser().parseFromString(data.getData('text/html'), 'text/html');
  return html.body.textContent?.trim() ? [] : [...data.files];
}

const frameOf = ({ target }: Event): Element | null =>
  target instanceof Element && !target.closest('button')
    ? target.closest('.nib-image-frame')
    : null;

/** The images in what is pasted that the document doesn't show yet. */
function findNewImages(pasted: Fragment, doc: Node): Set<string> {
  const ids = new Set<string>();
  pasted.descendants(({ type, attrs }) => {
    const id = type.name === 'image' && toImageId(attrs['src']);
    if (id) ids.add(id);
  });
  if (ids.size) {
    doc.descendants(({ type, attrs, isTextblock }) => {
      const id = type.name === 'image' && toImageId(attrs['src']);
      if (id) ids.delete(id);
      return !isTextblock;
    });
  }
  return ids;
}

function uploadsPlugin(store: ImageStore, { onUnfinished }: ImagesOptions): Plugin<ImagesState> {
  const uploads = new ImageUploads(store);
  const pasted = new PastedImages((source, id) => uploads.add(source, id));
  return new Plugin<ImagesState>({
    key: imagesKey,
    state: {
      init: () => ({ uploads, isAdding: false }),
      apply(tr, state) {
        const isAdding = tr.getMeta(imagesKey) as boolean | undefined;
        return isAdding === undefined || isAdding === state.isAdding
          ? state
          : { ...state, isAdding };
      },
    },
    view(view) {
      let before: 'sending' | 'failed' | null = null;
      let wasEditable = view.editable;
      const count = () => {
        let state: typeof before = null;
        // Not those the person removed again.
        if (uploads.hasUnfinished()) {
          view.state.doc.descendants((node) => {
            const id = node.type.name === 'image' && toImageId(node.attrs['src']);
            const upload = id ? uploads.get(id)?.state : undefined;
            if (upload === 'failed') state = upload;
            else if (id && !state && (upload === 'sending' || uploads.isLinking(id)))
              state = 'sending';
            return !node.isTextblock;
          });
        }
        if (state !== before) onUnfinished?.((before = state));
      };
      const stop = uploads.watch(count);
      return {
        update: (_view, { doc }) => {
          if (doc !== view.state.doc) count();
          // Not a part of the state, so ProseMirror wouldn't draw the images again.
          if (wasEditable !== view.editable) uploads.redraw();
          wasEditable = view.editable;
        },
        destroy() {
          stop();
          uploads.destroy();
        },
      };
    },
    props: {
      handleClickOn(view, _pos, node, pos, event) {
        if (node.type.name !== 'image' || !frameOf(event)) return false;
        if (view.editable) {
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
          view.focus();
        } else openImageViewer(view, pos);
        return true;
      },
      handleDoubleClickOn(view, _pos, node, pos, event) {
        if (node.type.name !== 'image' || !frameOf(event) || !view.editable) return false;
        openImageViewer(view, pos);
        return true;
      },
      transformPastedHTML: (html) => pasted.read(html),
      transformPasted(slice, view) {
        pasted.send(slice);
        const foreign = findNewImages(slice.content, view.state.doc);
        if (foreign.size) uploads.link(foreign);
        return slice;
      },
      handlePaste(view, event) {
        const files = pastedFiles(event);
        return files.length > 0 && insertImages(files)(view.state, view.dispatch);
      },
      handleDrop(view, event, _slice, moved) {
        const files = [...(event.dataTransfer?.files ?? [])];
        // The browser would open the file, and leave the document.
        if (moved || view.dragging || !files.length) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const place = at && findDropPlace(view.state, at.pos);
        if (place === null || !view.editable) return true;
        insertImages(files, place)(view.state, view.dispatch);
        view.focus();
        return true;
      },
    },
  });
}

/** Images in the document, kept in the store the app gives. */
export const images = (store: ImageStore, options: ImagesOptions = {}): EditorExtension =>
  createExtension({
    name: 'images',
    shortcuts: {
      ArrowUp: goToImage('up'),
      ArrowDown: goToImage('down'),
      ArrowLeft: goToImage('left'),
      ArrowRight: goToImage('right'),
      Enter: leaveCaption,
      Backspace: backspaceInCaption,
      Delete: deleteInCaption,
    },
    plugins: () => [
      uploadsPlugin(store, options),
      dropCursor({ class: 'nib-drop-line', width: 2, color: false }),
    ],
    nodeViews: { image: imageView },
    toolbar: [{ name: 'image', label: 'Image', icon, group: 'insert', command: addImage }],
    slashItems: [
      {
        name: 'image',
        label: 'Image',
        hint: 'From this device or the web',
        icon,
        keywords: ['picture', 'photo', 'upload', 'img'],
        command: canAddImage,
        opens: addImage,
      },
    ],
  });
