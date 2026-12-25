import { isSafeHref } from '@nib0-ui/model';
import { Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { canHaveMark, marksAtCursor } from '../../text-style';

/** A link in the text, and where it is. */
export interface LinkRange {
  readonly from: number;
  readonly to: number;
  readonly href: string;
}

const key = new PluginKey<boolean>('link');

/** Whether the person asked to add or change a link. `<nib-link-menu>` then shows a field. */
export const isEditingLink = (state: EditorState): boolean => key.getState(state) ?? false;

/** The whole link around the selection, or beside the cursor. */
export function linkAt({ selection }: EditorState): LinkRange | null {
  const { $from, $to, from, to } = selection;
  if (!$from.sameParent($to) || !$from.parent.isTextblock) return null;
  const links: { from: number; to: number; href: string }[] = [];
  $from.parent.forEach((node, offset) => {
    const mark = node.marks.find(({ type }) => type.name === 'link');
    if (!mark) return;
    const start = $from.start() + offset;
    const href = String(mark.attrs['href']);
    const last = links.at(-1);
    // Some bold words in a link make several pieces of text.
    if (last?.to === start && last.href === href) last.to += node.nodeSize;
    else links.push({ from: start, to: start + node.nodeSize, href });
  });
  return links.find((link) => link.from <= from && link.to >= to) ?? null;
}

export const editLink: Command = (state, dispatch) => {
  if (!canHaveMark(state, 'link')) return false;
  dispatch?.(state.tr.setMeta(key, true).scrollIntoView());
  return true;
};

export const stopEditingLink: Command = (state, dispatch) => {
  if (!isEditingLink(state)) return false;
  dispatch?.(state.tr.setMeta(key, false));
  return true;
};

/**
 * Changes the link here, or makes the selected text a link. With nothing selected,
 * the address itself is written. Refuses addresses that aren't safe to open.
 */
export const setLink =
  (href: string): Command =>
  (state, dispatch) => {
    if (!isSafeHref(href) || !canHaveMark(state, 'link')) return false;
    if (dispatch) {
      const mark = state.schema.marks['link'].create({ href });
      const { tr, selection } = state;
      const link = linkAt(state);
      if (link) {
        tr.addMark(link.from, link.to, mark);
      } else if (selection.empty) {
        const text = href.replace(/^(?:mailto|tel):/i, '');
        const marks = mark.addToSet(marksAtCursor(state));
        tr.replaceSelectionWith(state.schema.text(text, marks), false);
      } else {
        for (const { $from, $to } of selection.ranges) tr.addMark($from.pos, $to.pos, mark);
      }
      dispatch(tr.setMeta(key, false).scrollIntoView());
    }
    return true;
  };

/** Keeps the text. */
export const removeLink: Command = (state, dispatch) => {
  const type = state.schema.marks['link'];
  const { from, to } = linkAt(state) ?? state.selection;
  if (!state.doc.rangeHasMark(from, to, type)) return false;
  dispatch?.(state.tr.removeMark(from, to, type).setMeta(key, false).scrollIntoView());
  return true;
};

export const link = createExtension({
  name: 'link',
  shortcuts: { 'Mod-k': editLink },
  toolbar: [
    {
      name: 'link',
      label: 'Link',
      icon: 'M11 6l1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13M13 18l-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11M9 15l6-6',
      group: 'link',
      shortcut: 'Mod-k',
      command: editLink,
      isActive: (state) => linkAt(state) !== null,
    },
  ],
  plugins: () => [
    new Plugin<boolean>({
      key,
      state: {
        init: () => false,
        apply: (tr, editing) => (tr.getMeta(key) as boolean | undefined) ?? editing,
      },
      props: {
        /** A pasted address becomes a link: the selected text leads there, or the address itself. */
        handlePaste(view, event, _slice, forcedPlain) {
          const href = event.clipboardData?.getData('text/plain').trim();
          const { state } = view;
          if (forcedPlain || !isSafeHref(href)) return false;
          if (marksAtCursor(state).some((m) => m.type.spec.code)) return false;
          // What was copied from a page can have a better text than its address.
          const { empty } = state.selection;
          if (empty && event.clipboardData?.getData('text/html')) return false;
          if (linkAt(state) && empty) return false;
          return setLink(href)(state, view.dispatch, view);
        },
      },
    }),
  ],
});
