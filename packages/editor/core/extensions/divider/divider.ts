import { InputRule } from 'prosemirror-inputrules';
import type { Command } from 'prosemirror-state';
import { outsideCells } from '../../each-cell';
import { createExtension } from '../../extension';

/** Puts a line where the cursor is. The text after the cursor continues below it. */
export const insertDivider: Command = outsideCells((state, dispatch) => {
  const { divider, paragraph } = state.schema.nodes;
  const tr = state.tr.deleteSelection();
  const { $from } = tr.selection;
  if (!$from.parent.isTextblock) return false;
  // Before the split: a caption can't be split.
  const place = $from.index(-1);
  if (!$from.node(-1).canReplaceWith(place, place, divider)) return false;
  if ($from.parentOffset > 0) {
    const atEnd = $from.parentOffset === $from.parent.content.size;
    tr.split($from.pos, 1, atEnd ? [{ type: paragraph }] : undefined);
  }
  dispatch?.(tr.insert(tr.selection.$from.before(), divider.create()).scrollIntoView());
  return true;
});

const icon = 'M8 8l4-4 4 4M16 16l-4 4-4-4M3 12h18';

export const divider = createExtension({
  name: 'divider',
  inputRules: ({ nodes }) => [
    new InputRule(/^---$/, (state, _match, start, end) => {
      const { $from } = state.selection;
      if ($from.parent.type !== nodes['paragraph']) return null;
      return state.tr.delete(start, end).insert($from.before(), nodes['divider'].create());
    }),
  ],
  toolbar: [
    {
      name: 'divider',
      label: 'Divider',
      icon,
      group: 'insert',
      command: insertDivider,
    },
  ],
  slashItems: [
    {
      name: 'divider',
      label: 'Divider',
      hint: 'A line between sections',
      icon,
      keywords: ['line', 'horizontal', 'separator', 'hr'],
      command: insertDivider,
    },
  ],
});
