import { INDENT } from '@nib0-ui/model';
import { chainCommands } from 'prosemirror-commands';
import { TextSelection, type Command } from 'prosemirror-state';
import { always, changeFormat } from '../../block-state';
import { createExtension } from '../../extension';
import { indentItem, outdentItem } from '../list/list-commands';

/** One step for each selected block. Items of a list move with the list instead. */
const moveBlocks = (step: number): Command =>
  changeFormat(
    'indent',
    (indent) => Math.max(0, Math.min(Number(indent) + step, INDENT.max)) || null,
    (node) => node.type.name === 'list',
  );

/** In a list, the items go one level in. */
export const increaseIndent = chainCommands(indentItem, moveBlocks(INDENT.step));
/** In a list, the items go one level out, and from the first level out of the list. */
export const decreaseIndent = chainCommands(outdentItem, moveBlocks(-INDENT.step));

/** Backspace at the start of an indented block, before it joins the one above. */
const outdentAtStart: Command = (state, dispatch) => {
  const $cursor = state.selection instanceof TextSelection ? state.selection.$cursor : null;
  if (!$cursor || $cursor.parentOffset > 0) return false;
  return moveBlocks(-INDENT.step)(state, dispatch);
};

export const indent = createExtension({
  name: 'indent',
  shortcuts: {
    'Mod-]': always(increaseIndent),
    'Mod-[': always(decreaseIndent),
    Backspace: outdentAtStart,
    'Mod-Backspace': outdentAtStart,
  },
  toolbar: [
    {
      name: 'decrease-indent',
      label: 'Decrease indent',
      icon: 'M21 5H11M21 12H11M21 19H11M7 8l-4 4 4 4',
      group: 'paragraph',
      shortcut: 'Mod-[',
      command: decreaseIndent,
    },
    {
      name: 'increase-indent',
      label: 'Increase indent',
      icon: 'M21 5H11M21 12H11M21 19H11M3 8l4 4-4 4',
      group: 'paragraph',
      shortcut: 'Mod-]',
      command: increaseIndent,
    },
  ],
});
