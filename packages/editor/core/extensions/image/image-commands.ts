import { IMAGE_WIDTH, MAX_ALT_LENGTH, toImageSource } from '@nib0-ui/model';
import { Fragment, Slice, type Node } from 'prosemirror-model';
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Command,
  type EditorState,
} from 'prosemirror-state';
import { dropPoint } from 'prosemirror-transform';
import type { EditorView } from 'prosemirror-view';
import { imageAt, imagesKey, isAddingImage, selectedImage } from './image-state';
import { openImageViewer } from './image-viewer';

/** One press of "Smaller" or "Larger", in parts of 100 of the text's width. */
const STEP = 10;

/**
 * Where a new image goes: in the place of an empty paragraph, or below the block with
 * the cursor. Selected text stays, because nobody expects a picture to delete it.
 */
function findPlace(state: EditorState): { from: number; to: number } | null {
  const { $to } = state.selection;
  const { image, paragraph } = state.schema.nodes;
  if ($to.parent.type === paragraph && !$to.parent.content.size && $to.depth) {
    const index = $to.index(-1);
    if ($to.node(-1).canReplaceWith(index, index + 1, image)) {
      return { from: $to.before(), to: $to.after() };
    }
  }
  for (let depth = $to.depth; depth >= 0; depth--) {
    const isHere = depth === $to.depth;
    const index = isHere ? $to.index() : $to.indexAfter(depth);
    if (!$to.node(depth).canReplaceWith(index, index, image)) continue;
    const pos = isHere ? $to.pos : $to.after(depth + 1);
    return { from: pos, to: pos };
  }
  return null;
}

/** Whether an image can be added here. */
export const canAddImage = (state: EditorState): boolean => findPlace(state) !== null;

/** Asks for an image. `<nib-image-tools>` shows the question. */
export const addImage: Command = (state, dispatch) => {
  // Without plugins, a state can't say whether there is a store.
  if (state.plugins.length && !imagesKey.getState(state)) return false;
  if (!canAddImage(state)) return false;
  dispatch?.(state.tr.setMeta(imagesKey, true).scrollIntoView());
  return true;
};

export const stopAddingImage: Command = (state, dispatch) => {
  if (!isAddingImage(state)) return false;
  dispatch?.(state.tr.setMeta(imagesKey, false));
  return true;
};

/**
 * Adds files or addresses from the web, each as an image, at the cursor or at `at`. The
 * images are in the text at once, and on their way to the store.
 */
export const insertImages =
  (sources: readonly (Blob | string)[], at?: number): Command =>
  (state, dispatch) => {
    const uploads = imagesKey.getState(state)?.uploads;
    const { image, paragraph } = state.schema.nodes;
    const place = at === undefined ? findPlace(state) : { from: at, to: at };
    if (!uploads || !place || !sources.length) return false;
    if (!dispatch) return true;

    const nodes = sources.map((source) =>
      image.create({ src: toImageSource(uploads.add(source)) }),
    );
    const tr = state.tr.replaceWith(place.from, place.to, nodes);
    const end = place.from + Fragment.from(nodes).size;
    // There must be a line to write on below it.
    if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, paragraph.create());
    tr.setSelection(Selection.near(tr.doc.resolve(end), 1));
    dispatch(tr.setMeta(imagesKey, false).scrollIntoView());
    return true;
  };

/** The place for a dropped image that is closest to a position, or null when there is none. */
export function findDropPlace({ doc, schema }: EditorState, pos: number): number | null {
  const image = schema.nodes['image'].create({
    src: toImageSource('00000000-0000-4000-8000-000000000000'),
  });
  return dropPoint(doc, pos, new Slice(Fragment.from(image), 0, 0));
}

const change =
  (name: string, value: (image: Node) => unknown): Command =>
  (state, dispatch) => {
    const image = imageAt(state);
    if (!image) return false;
    const next = value(image.node);
    if (next === image.node.attrs[name]) return false;
    dispatch?.(state.tr.setNodeAttribute(image.pos, name, next));
    return true;
  };

/** What someone who can't see the image is told. Empty text removes it. */
export const setImageDescription = (text: string): Command =>
  change('alt', () => text.trim().slice(0, MAX_ALT_LENGTH) || null);

/** In parts of 100 of the text's width. Null is the image's own size. */
export const setImageWidth = (width: number | null): Command =>
  change('width', () => (width === null ? null : toWidth(width)));

/** The closest width an image can have. */
export const toWidth = (width: number): number =>
  Math.round(Math.max(IMAGE_WIDTH.min, Math.min(width, IMAGE_WIDTH.max)) * 10) / 10;

/** How wide an image is now. One without a width of its own is measured on the screen. */
function widthOf(view: EditorView | undefined, { node, pos }: { node: Node; pos: number }): number {
  const known = node.attrs['width'] as number | null;
  if (known !== null) return known;
  const block = view?.nodeDOM(pos) as HTMLElement | null | undefined;
  const frame = block?.firstElementChild;
  const [all, own] = [block, frame].map((box) => box?.getBoundingClientRect().width ?? 0);
  return all ? toWidth((own / all) * 100) : IMAGE_WIDTH.max;
}

/** Makes the image one step larger (1) or smaller (-1). */
export const resizeImage =
  (by: 1 | -1): Command =>
  (state, dispatch, view) => {
    const image = imageAt(state);
    if (!image) return false;
    const width = widthOf(view, image);
    const steps = width / STEP;
    const next = toWidth((by > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * STEP);
    if (next === width) return false;
    return setImageWidth(next)(state, dispatch);
  };

/** Puts the cursor in the caption, and makes one if there is none. */
export const editCaption: Command = (state, dispatch) => {
  const image = imageAt(state);
  if (!image) return false;
  if (dispatch) {
    const { tr, schema } = state;
    const start = image.pos + 1;
    if (!image.node.childCount) tr.insert(start, schema.nodes['caption'].create());
    const caption = tr.doc.resolve(start).nodeAfter!;
    tr.setSelection(TextSelection.create(tr.doc, start + 1 + caption.content.size));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** Deletes the image at a position. */
export const deleteImageAt =
  (pos: number): Command =>
  (state, dispatch) => {
    const $pos = state.doc.resolve(pos);
    const image = $pos.nodeAfter;
    if (image?.type.name !== 'image') return false;
    if (dispatch) {
      const { tr } = state;
      const index = $pos.index();
      // The document, a cell or an item can't be left without any block.
      if ($pos.parent.canReplace(index, index + 1)) tr.delete(pos, pos + image.nodeSize);
      else tr.replaceWith(pos, pos + image.nodeSize, state.schema.nodes['paragraph'].create());
      tr.setSelection(Selection.near(tr.doc.resolve(pos), 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

export const deleteImage: Command = (state, dispatch) => {
  const image = imageAt(state);
  return !!image && deleteImageAt(image.pos)(state, dispatch);
};

/** Shows the image as large as the window. */
export const viewImage: Command = (state, dispatch, view) => {
  const image = imageAt(state);
  if (!image) return false;
  if (dispatch && view) openImageViewer(view, image.pos);
  return true;
};

/**
 * The image that an arrow key reaches next. An image holds no text of its own, so
 * without this the cursor would jump over it.
 */
function besideCursor(state: EditorState, by: 1 | -1): Selection | null {
  const { doc, selection } = state;
  const selected = selectedImage(state);
  let $pos;
  if (selected) {
    if (by > 0 && selected.node.childCount) return TextSelection.create(doc, selected.pos + 2);
    $pos = doc.resolve(by > 0 ? selection.to : selection.from);
  } else {
    const { $head } = selection;
    if (!selection.empty || !$head.parent.isTextblock) return null;
    if ($head.parent.type.name === 'caption' && by < 0 && $head.index(-1) === 0) {
      return NodeSelection.create(doc, $head.before(-1));
    }
    $pos = doc.resolve(by > 0 ? $head.after() : $head.before());
  }

  let node = by > 0 ? $pos.nodeAfter : $pos.nodeBefore;
  while (!node) {
    // Out of a cell, the arrow keys go to the next one.
    if (!$pos.depth || $pos.parent.type.name === 'table_cell') return null;
    $pos = doc.resolve(by > 0 ? $pos.after() : $pos.before());
    node = by > 0 ? $pos.nodeAfter : $pos.nodeBefore;
  }
  let start = by > 0 ? $pos.pos : $pos.pos - node.nodeSize;
  while (node.type.name !== 'image' && !node.isTextblock && node.childCount) {
    const child: Node = by > 0 ? node.firstChild! : node.lastChild!;
    start += by > 0 ? 1 : 1 + node.content.size - child.nodeSize;
    node = child;
  }
  if (node.type.name !== 'image') return null;
  // From below, the caption comes before the image.
  return by < 0 && node.childCount ? null : NodeSelection.create(doc, start);
}

/** For an arrow key: selects the image beside the cursor, or goes on from it. */
export const goToImage =
  (key: 'up' | 'down' | 'left' | 'right'): Command =>
  (state, dispatch, view) => {
    const next = besideCursor(state, key === 'down' || key === 'right' ? 1 : -1);
    if (!next || (!selectedImage(state) && !view?.endOfTextblock(key))) return false;
    dispatch?.(state.tr.setSelection(next).scrollIntoView());
    return true;
  };

const inCaption = ({ selection: { $from, $to } }: EditorState): boolean =>
  $from.parent.type.name === 'caption' && $from.sameParent($to);

/** Enter in a caption goes on below the image. */
export const leaveCaption: Command = (state, dispatch) => {
  if (!inCaption(state)) return false;
  if (dispatch) {
    const { tr, schema } = state;
    const below = state.selection.$from.after(-1);
    tr.insert(below, schema.nodes['paragraph'].create());
    dispatch(tr.setSelection(TextSelection.create(tr.doc, below + 1)).scrollIntoView());
  }
  return true;
};

/** Backspace at the start of a caption: an empty one goes away, and the image is selected. */
export const backspaceInCaption: Command = (state, dispatch) => {
  const { selection, tr } = state;
  const { $from, empty } = selection;
  if (!empty || !inCaption(state) || $from.parentOffset > 0) return false;
  const image = $from.before(-1);
  if (!$from.parent.content.size) tr.delete($from.before(), $from.after());
  dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, image)).scrollIntoView());
  return true;
};

/** Delete at the end of a caption: what comes after the image must not move into it. */
export const deleteInCaption: Command = (state) => {
  const { $from, empty } = state.selection;
  return empty && inCaption(state) && $from.parentOffset === $from.parent.content.size;
};
