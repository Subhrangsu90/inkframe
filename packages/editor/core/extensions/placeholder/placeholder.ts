import { Plugin, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { createExtension, type EditorExtension } from '../../extension';

const isEmpty = ({ doc, schema }: EditorState): boolean =>
  doc.childCount === 1 &&
  doc.firstChild!.type === schema.nodes['paragraph'] &&
  doc.firstChild!.content.size === 0;

/** A hint in an empty document, for screen readers too. It is never a part of the text. */
export const placeholder = (text: string): EditorExtension =>
  createExtension({
    name: 'placeholder',
    plugins: () => {
      let view: EditorView | undefined;
      const isShown = (state: EditorState) => isEmpty(state) && (view?.editable ?? true);
      return [
        new Plugin({
          view: (created) => {
            view = created;
            return {};
          },
          props: {
            attributes: (state): Record<string, string> =>
              isShown(state) ? { 'aria-placeholder': text } : {},
            decorations: (state) =>
              isShown(state)
                ? DecorationSet.create(state.doc, [
                    Decoration.node(0, state.doc.content.size, { 'data-placeholder': text }),
                  ])
                : null,
          },
        }),
      ];
    },
  });
