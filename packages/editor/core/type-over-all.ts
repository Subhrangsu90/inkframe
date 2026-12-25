import type { Mark } from 'prosemirror-model';
import { AllSelection, Plugin } from 'prosemirror-state';

/**
 * Typing over the whole document (Ctrl+A) keeps the format its text began with, as
 * in Word. ProseMirror finds no format there, because the selection starts outside
 * the first paragraph.
 */
export const typeOverAll = () =>
  new Plugin({
    props: {
      handleTextInput(view, from, to, text) {
        const { doc, selection, tr } = view.state;
        // The range differs when the browser already changed a part of the text itself.
        const isAll = from === 0 && to === doc.content.size;
        if (!isAll || !(selection instanceof AllSelection)) return false;

        let marks: readonly Mark[] | undefined;
        doc.descendants((node) => {
          if (node.isText) marks ??= node.marks;
          return !marks;
        });
        if (!marks?.length) return false;

        tr.insertText(text);
        const end = tr.selection.from;
        for (const mark of marks) tr.addMark(end - text.length, end, mark);
        view.dispatch(tr.scrollIntoView());
        return true;
      },
    },
  });
