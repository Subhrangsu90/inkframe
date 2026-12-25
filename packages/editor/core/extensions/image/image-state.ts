import { toImageId } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import { NodeSelection, PluginKey, type EditorState } from 'prosemirror-state';
import type { ImageUploads } from './image-uploads';

export interface ImagesState {
  readonly uploads: ImageUploads;
  /** The person asked to add an image. `<nib-image-tools>` then asks which one. */
  readonly isAdding: boolean;
}

export const imagesKey = new PluginKey<ImagesState>('images');

/** An image in the document, and where it is. */
export interface ImageBlock {
  readonly node: Node;
  readonly pos: number;
  readonly id: string | null;
}

/** The image that is selected as a whole. */
export function selectedImage({ selection }: EditorState): ImageBlock | null {
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return null;
  const { node, from } = selection;
  return { node, pos: from, id: toImageId(node.attrs['src']) };
}

/** The selected image, or the one whose caption has the cursor. */
export function imageAt(state: EditorState): ImageBlock | null {
  const selected = selectedImage(state);
  if (selected) return selected;
  const { $from, $to } = state.selection;
  if ($from.parent.type.name !== 'caption' || !$from.sameParent($to)) return null;
  const node = $from.node(-1);
  return { node, pos: $from.before(-1), id: toImageId(node.attrs['src']) };
}

/** Whether the person asked to add an image. */
export const isAddingImage = (state: EditorState): boolean =>
  imagesKey.getState(state)?.isAdding ?? false;
