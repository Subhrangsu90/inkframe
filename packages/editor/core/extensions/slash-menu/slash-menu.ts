import {
  Plugin,
  PluginKey,
  TextSelection,
  type Command,
  type EditorState,
} from 'prosemirror-state';
import { runOn } from '../../compose';
import { createExtension } from '../../extension';
import type { SlashItem } from '../../slash-item';

/** What is typed after the `/`, and where that text is. */
export interface SlashQuery {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

const key = new PluginKey<SlashQuery | null>('slash-menu');

/** What was typed after a `/`, or null when the menu is closed. */
export const slashQuery = (state: EditorState): SlashQuery | null => key.getState(state) ?? null;

/** Closes the menu and leaves the text as it is. */
export const closeSlashMenu: Command = (state, dispatch) => {
  if (!slashQuery(state)) return false;
  dispatch?.(state.tr.setMeta(key, 'close'));
  return true;
};

/**
 * Puts a block where the `/` was typed. A paragraph that holds only that becomes
 * the block. Any other text stays as it is, and the block comes below it.
 */
export const insertSlashItem =
  (item: SlashItem): Command =>
  (state, dispatch, view) => {
    const query = slashQuery(state);
    if (!query) return false;
    const tr = state.tr.delete(query.from, query.to);
    const { $from } = tr.selection;
    if ($from.parent.content.size > 0) {
      // The space before the "/" was typed only for the menu.
      const isAtEnd = $from.parentOffset === $from.parent.content.size;
      if (isAtEnd && $from.nodeBefore?.text?.endsWith(' ')) tr.delete($from.pos - 1, $from.pos);
      const { $from: $cursor } = tr.selection;
      const { paragraph } = state.schema.nodes;
      const index = $cursor.indexAfter(-1);
      if (!$cursor.node(-1).canReplaceWith(index, index, paragraph)) return false;
      const below = $cursor.after();
      tr.insert(below, paragraph.create());
      tr.setSelection(TextSelection.create(tr.doc, below + 1));
    }
    if (!runOn(tr, item.command)) return false;
    dispatch?.(tr.setMeta(key, 'close').scrollIntoView());
    if (dispatch && view) item.opens?.(view.state, view.dispatch, view);
    return true;
  };

/** Found by the text and not by its position, which someone else's edit can lose. */
function findQuery({ selection }: EditorState): SlashQuery | null {
  if (!(selection instanceof TextSelection) || !selection.$cursor) return null;
  const { parent, parentOffset, pos } = selection.$cursor;
  const before = parent.textBetween(0, parentOffset, null, (leaf) =>
    leaf.type.name === 'hard_break' ? '\n' : '\ufffc',
  );
  // After a space it is no longer a menu: "1 / 2".
  const text = /(?:^|\s)\/((?!\s)[^/]*)$/.exec(before)?.[1];
  return text === undefined ? null : { from: pos - text.length - 1, to: pos, text };
}

/** Remembers that a `/` was typed. `<nib-slash-menu>` shows the menu. */
export const slashMenu = createExtension({
  name: 'slash_menu',
  plugins: () => [
    new Plugin<SlashQuery | null>({
      key,
      state: {
        init: () => null,
        apply(tr, query, _before, state) {
          const meta = tr.getMeta(key);
          if (meta === 'close') return null;
          return query || meta === 'open' ? findQuery(state) : null;
        },
      },
      props: {
        // Only typing opens it, not a "/" that was there before or is pasted.
        handleTextInput(view, from, to, text) {
          const { state } = view;
          const $from = state.doc.resolve(from);
          const isCode =
            !!$from.parent.type.spec.code ||
            (state.storedMarks ?? $from.marks()).some((m) => m.type.spec.code);
          // Below a caption there is no place for another block.
          const isCaption = $from.parent.type.name === 'caption';
          if (text !== '/' || !$from.parent.isTextblock || isCode || isCaption) return false;
          view.dispatch(state.tr.insertText('/', from, to).setMeta(key, 'open').scrollIntoView());
          return true;
        },
      },
    }),
  ],
});
