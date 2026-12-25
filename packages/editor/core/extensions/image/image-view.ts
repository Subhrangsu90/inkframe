import { toImageId } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import type { EditorView, NodeViewConstructor } from 'prosemirror-view';
import { changeAttribute, connectKeys } from '../../node-view-controls';
import { deleteImageAt, toWidth } from './image-commands';
import { imagesKey } from './image-state';
import type { ImageProblem } from './image-store';
import { openImageViewer } from './image-viewer';

/** How long to wait before looking again for an image that someone else sends, in seconds. */
const WAITS = [1, 1, 2, 2, 4, 8, 15, 30, 30, 60, 60, 60, 60];
/** Said for an image without a description, in the editor only. */
const NO_ALT = 'Image without a description';

const messages: Record<ImageProblem, (maxBytes: number) => string> = {
  wrong_type: () => "This file can't be shown. Use a PNG, JPEG, GIF or WebP image.",
  too_large: (maxBytes) =>
    `This image is too large. The limit is ${Math.floor(maxBytes / 1_000_000)} MB.`,
  not_reachable: () => 'There is no image to get at this address.',
  failed: () => "The image wasn't uploaded. Check your connection and try again.",
};

/** The size of the file, so that the page doesn't jump the next time. Not a step to undo. */
function rememberSize(view: EditorView, pos: number | undefined, image: HTMLImageElement): void {
  const { naturalWidth, naturalHeight } = image;
  if (pos === undefined || !naturalWidth || !naturalHeight || !view.editable) return;
  const tr = view.state.tr
    .setNodeAttribute(pos, 'pixel_width', naturalWidth)
    .setNodeAttribute(pos, 'pixel_height', naturalHeight)
    .setMeta('addToHistory', false);
  // It just pushed the line with the cursor down.
  if (view.hasFocus()) tr.scrollIntoView();
  view.dispatch(tr);
}

/**
 * An image with what happens to its file: on its way, failed with a way to try again,
 * or not here yet because someone else sends it. Its sides can be dragged.
 */
export const imageView: NodeViewConstructor = (first, view, getPos) => {
  const { ownerDocument } = view.dom;
  const create = <T extends keyof HTMLElementTagNameMap>(tag: T, className = '') => {
    const element = ownerDocument.createElement(tag);
    element.className = className;
    return element;
  };
  const { uploads } = imagesKey.getState(view.state)!;
  const { store } = uploads;

  const dom = create('figure', 'nib-image');
  const frame = create('div', 'nib-image-frame');
  const image = create('img');
  const status = create('div', 'nib-image-status');
  const message = create('p');
  const progress = create('progress');
  const buttons = create('div');
  const retry = create('button');
  const remove = create('button');
  const contentDOM = create('div', 'nib-image-captions');
  frame.contentEditable = 'false';
  image.draggable = false;
  image.loading = 'lazy';
  message.setAttribute('role', 'status');
  progress.ariaLabel = 'Uploading image';
  retry.type = remove.type = 'button';
  retry.textContent = 'Try again';
  remove.textContent = 'Remove image';
  buttons.append(retry, remove);
  connectKeys(view, buttons);
  status.append(message, progress, buttons);
  const grips = ['left', 'right'].map((side) => {
    const grip = create('div', 'nib-image-grip');
    grip.dataset['side'] = side;
    grip.ariaHidden = 'true';
    return grip;
  });
  frame.append(image, status, ...grips);
  dom.append(frame, contentDOM);

  let node = first;
  let id = toImageId(node.attrs['src']);
  let looked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let drag: AbortController | null = null;
  let isGone = false;

  const show = (state: 'ready' | 'sending' | 'waiting' | 'failed', text = '') => {
    dom.dataset['state'] = state;
    if (message.textContent !== text) message.textContent = text;
    progress.hidden = state !== 'sending';
    buttons.hidden = state === 'ready' || state === 'sending';
    remove.hidden = !view.editable;
    drawRole();
  };
  const load = (src: string) => {
    if (image.getAttribute('src') !== src) image.src = src;
    show('ready');
  };

  /** What this editor knows about the file, or the address of the store. */
  const draw = () => {
    clearTimeout(timer);
    if (!id) return show('failed', "This image can't be shown.");
    const upload = uploads.get(id);
    if (!upload || (upload.state === 'done' && !upload.preview)) return load(store.url(id));
    if (upload.preview && image.src !== upload.preview) image.src = upload.preview;
    if (upload.state === 'done') return show('ready');
    if (upload.state === 'failed') {
      show('failed', messages[upload.problem ?? 'failed'](store.maxBytes));
      retry.hidden = !uploads.canRetry(id);
      return;
    }
    show('sending', typeof upload.source === 'string' ? 'Getting the image…' : 'Uploading…');
    if (upload.progress === null) progress.removeAttribute('value');
    else progress.value = upload.progress;
  };

  /** Asks the store before asking for the file again, so that waiting causes no errors. */
  const look = async () => {
    clearTimeout(timer);
    if (!id) return;
    let isReady = false;
    let text = "The image can't be loaded. Check your connection and try again.";
    try {
      isReady = await store.isReady(id);
      if (!isReady) text = "This image isn't uploaded yet.";
    } catch {
      // No connection. The next look says more.
    }
    if (isGone || uploads.get(id)) return;
    if (isReady && looked < WAITS.length) {
      // Without this, the browser would not ask for the same address again.
      image.removeAttribute('src');
      image.src = store.url(id);
    }
    show('waiting', text);
    retry.hidden = false;
    if (looked < WAITS.length) timer = setTimeout(look, WAITS[looked++] * 1000);
  };

  image.addEventListener('error', () => {
    if (!id || uploads.get(id)?.preview || !image.hasAttribute('src')) return;
    if (dom.dataset['state'] === 'ready') void look();
  });
  image.addEventListener('load', () => {
    if (!id) return;
    const upload = uploads.get(id);
    if (upload && node.attrs['pixel_width'] === null) rememberSize(view, getPos(), image);
    if (upload) return;
    clearTimeout(timer);
    looked = 0;
    show('ready');
  });
  retry.addEventListener('click', () => {
    if (!id) return;
    if (uploads.get(id)) uploads.retry(id);
    else {
      looked = 0;
      void look();
    }
    view.focus();
  });
  remove.addEventListener('click', () => {
    const pos = getPos();
    if (pos === undefined || !view.editable) return;
    deleteImageAt(pos)(view.state, view.dispatch);
    view.focus();
  });

  /** A reader opens the image by pressing it. In the editor a press selects it. */
  function drawRole() {
    const opens = !view.editable && dom.dataset['state'] === 'ready';
    if (opens) {
      frame.setAttribute('role', 'button');
      frame.tabIndex = 0;
      frame.ariaLabel = `View larger: ${image.alt}`;
    } else {
      for (const name of ['role', 'tabindex', 'aria-label']) frame.removeAttribute(name);
    }
  }
  frame.addEventListener('keydown', (event) => {
    if (event.target !== frame || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    const pos = getPos();
    if (pos !== undefined && !view.editable) openImageViewer(view, pos);
  });

  const setWidth = (width: number | null) => {
    frame.style.width = width === null ? '' : `${width}%`;
    frame.toggleAttribute('data-sized', width !== null);
  };
  const drawAttributes = ({ attrs }: Node) => {
    image.alt = attrs['alt'] || NO_ALT;
    for (const name of ['width', 'height']) {
      const pixels = attrs[`pixel_${name}`];
      if (pixels) image.setAttribute(name, String(pixels));
      else image.removeAttribute(name);
    }
    if (!drag) setWidth(attrs['width']);
    drawRole();
  };

  for (const grip of grips) {
    // The text keeps the focus and its selection.
    grip.addEventListener('mousedown', (event) => event.preventDefault());
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !view.editable) return;
      const start = event.clientX;
      const side = grip.dataset['side'] === 'left' ? -1 : 1;
      // In parts of the text's width, so it is right at any zoom.
      const all = dom.getBoundingClientRect().width;
      const own = frame.getBoundingClientRect().width;
      const at = ({ clientX }: PointerEvent) =>
        toWidth(((own + (clientX - start) * side) / all) * 100);

      drag?.abort();
      const { signal } = (drag = new AbortController());
      grip.setPointerCapture(event.pointerId);
      dom.classList.add('is-resized');
      signal.addEventListener('abort', () => {
        dom.classList.remove('is-resized');
        drag = null;
        setWidth(node.attrs['width']);
      });
      grip.addEventListener('pointermove', (event) => setWidth(at(event)), { signal });
      grip.addEventListener(
        'pointerup',
        (event) => {
          const width = at(event);
          const isMoved = event.clientX !== start;
          drag?.abort();
          if (isMoved && width !== node.attrs['width'])
            changeAttribute(view, getPos, 'width', width);
        },
        { signal },
      );
      grip.addEventListener('pointercancel', () => drag?.abort(), { signal });
      ownerDocument.addEventListener(
        'keydown',
        (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          drag?.abort();
        },
        { signal, capture: true },
      );
    });
  }

  const stopWatching = uploads.watch((changed) => {
    if (changed === null) {
      remove.hidden = !view.editable;
      drawRole();
    } else if (changed === id) draw();
  });
  drawAttributes(node);
  draw();

  return {
    dom,
    contentDOM,
    update(next) {
      if (next.type !== node.type) return false;
      const isSame = next.attrs['src'] === node.attrs['src'];
      node = next;
      drawAttributes(next);
      if (!isSame) {
        id = toImageId(next.attrs['src']);
        looked = 0;
        draw();
      }
      return true;
    },
    stopEvent: ({ target }) =>
      buttons.contains(target as globalThis.Node) || grips.includes(target as HTMLDivElement),
    ignoreMutation: (mutation) =>
      mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
    destroy() {
      isGone = true;
      clearTimeout(timer);
      drag?.abort();
      stopWatching();
    },
  };
};
