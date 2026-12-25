import { LIST_KINDS, type ListKind } from '@nib0-ui/model';
import { InputRule } from 'prosemirror-inputrules';
import type { Attrs } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import { keepingBlockFormat } from '../../block-state';
import { createExtension } from '../../extension';
import { listItemView } from './list-item-view';
import {
  backspaceInList,
  deleteInList,
  indentItem,
  insertList,
  isInList,
  outdentItem,
  splitItem,
  stayInList,
  toggleList,
  toggleTask,
  wrapInItem,
} from './list-commands';

export { indentItem, outdentItem, toggleList, toggleTask } from './list-commands';

const KINDS: Record<
  ListKind,
  { label: string; shortcut: string; icon: string; hint: string; keywords: string[] }
> = {
  bullet: {
    label: 'Bullet list',
    shortcut: 'Mod-Shift-8',
    hint: 'Points in any order',
    keywords: ['unordered', 'ul'],
    icon: 'M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13',
  },
  ordered: {
    label: 'Numbered list',
    shortcut: 'Mod-Shift-7',
    hint: 'Steps in order',
    keywords: ['ordered', 'ol'],
    icon: 'M11 5h10M11 12h10M11 19h10M4 4h1v5M4 9h2M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02',
  },
  task: {
    label: 'Task list',
    shortcut: 'Mod-Shift-6',
    hint: 'Check things off',
    keywords: ['todo', 'to-do', 'checklist', 'checkbox'],
    icon: 'M13 5h8M13 12h8M13 19h8M3 17l2 2 4-4M3 7l2 2 4-4',
  },
};

/** Typing a sign and a space at the start of a paragraph makes it an item. */
const listRule = (
  sign: RegExp,
  kind: ListKind,
  read: (match: RegExpMatchArray) => { start?: number; item?: Attrs } = () => ({}),
) =>
  new InputRule(sign, (state, match, from, to) => {
    const { $from } = state.selection;
    const { list, list_item: item, paragraph } = state.schema.nodes;
    // "1. " at the start of a heading is a part of its text.
    if ($from.parent.type !== paragraph || $from.depth === 0) return null;
    const { start = 1, item: itemAttrs } = read(match);
    const tr = state.tr.delete(from, to);

    if ($from.node(-1).type === item && $from.index(-1) === 0) {
      // "- [ ] " in one go. Other signs in an item are text.
      if (kind !== 'task' || $from.node(-2).childCount > 1) return null;
      if ($from.node(-2).attrs['kind'] === 'task') return null;
      return tr
        .setNodeAttribute($from.before(-2), 'kind', kind)
        .setNodeMarkup($from.before(-1), null, itemAttrs);
    }

    const [index, pos] = [$from.index(-1), $from.before()];
    if (!$from.node(-1).canReplaceWith(index, index + 1, list)) return null;
    wrapInItem(tr, pos, tr.doc.resolve(pos).nodeAfter!, { kind, start }, itemAttrs);
    const above = tr.doc.resolve(pos).nodeBefore;
    const isSame = above?.type === list && above.attrs['kind'] === kind;
    if (isSame && (kind !== 'ordered' || above.attrs['start'] + above.childCount === start)) {
      tr.join(pos);
    }
    return tr;
  });

/** Tab moves items, so Esc and then Tab leaves the editor with the keyboard. */
const leaveWithEscape = () => {
  let escaped = false;
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        const { key } = event;
        if (key === 'Shift') return false;
        const leaves = escaped && key === 'Tab';
        escaped = key === 'Escape';
        if (leaves) return false;
        if (key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return false;
        const command = stayInList(event.shiftKey ? outdentItem : indentItem);
        if (!command(view.state, view.dispatch, view)) return false;
        event.preventDefault();
        return true;
      },
    },
  });
};

export const list = createExtension({
  name: 'list',
  shortcuts: {
    ...Object.fromEntries(LIST_KINDS.map((kind) => [KINDS[kind].shortcut, toggleList(kind)])),
    'Mod-Enter': toggleTask,
    Enter: keepingBlockFormat(splitItem),
    Backspace: backspaceInList,
    'Mod-Backspace': backspaceInList,
    Delete: deleteInList,
    'Mod-Delete': deleteInList,
  },
  inputRules: () => [
    listRule(/^[-+*]\s$/, 'bullet'),
    listRule(/^(\d{1,3})[.)]\s$/, 'ordered', ([, start]) => ({ start: Number(start) })),
    listRule(/^\[([ xX]?)\]\s$/, 'task', ([, mark]) => ({
      item: { checked: mark.toLowerCase() === 'x' },
    })),
  ],
  plugins: () => [leaveWithEscape()],
  nodeViews: { list_item: listItemView },
  toolbar: LIST_KINDS.map((kind) => ({
    name: `${kind}-list`,
    group: 'lists',
    command: toggleList(kind),
    isActive: isInList(kind),
    ...KINDS[kind],
  })),
  slashItems: LIST_KINDS.map((kind) => ({
    name: `${kind}-list`,
    command: insertList(kind),
    ...KINDS[kind],
  })),
});
