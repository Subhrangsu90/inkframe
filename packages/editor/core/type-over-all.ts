import type { Mark, Node } from 'prosemirror-model';
import { AllSelection, Plugin, TextSelection } from 'prosemirror-state';

/**
 * Typing over the whole document (Ctrl+A) keeps the format and the style its text
 * began with, as in Word. ProseMirror finds neither there, because the selection
 * starts outside the first paragraph.
 */
export const typeOverAll = () =>
  new Plugin({
    props: {
      handleTextInput(view, from, to, text) {
        const { doc, selection, tr } = view.state;
        // The range differs when the browser already changed a part of the text itself.
        const isAll = from === 0 && to === doc.content.size;
        if (!isAll || !(selection instanceof AllSelection)) return false;

        let block: Node | undefined;
        let marks: readonly Mark[] | undefined;
        doc.descendants((node) => {
          if (node.isTextblock) block ??= node;
          if (node.isText) marks ??= node.marks;
          return !marks;
        });
        if (!block) return false;

        const first = block.type.create(
          block.attrs,
          view.state.schema.text(text, block.type.allowedMarks(marks ?? [])),
        );
        tr.replaceWith(0, doc.content.size, first);
        tr.setSelection(TextSelection.create(tr.doc, 1 + text.length));
        view.dispatch(tr.scrollIntoView());
        return true;
      },
    },
  });
