import type { ListKind } from '@nib0-ui/model';
import { chainCommands, joinTextblockBackward, joinTextblockForward } from 'prosemirror-commands';
import {
  Fragment,
  Slice,
  type Attrs,
  type Node,
  type NodeRange,
  type ResolvedPos,
} from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItemKeepMarks } from 'prosemirror-schema-list';
import { TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state';
import { canJoin, ReplaceAroundStep } from 'prosemirror-transform';
import { runOn } from '../../compose';
import { inEveryCell, toggleInCells } from '../../each-cell';

const isList = (node: Node | null | undefined): node is Node => node?.type.name === 'list';
const isListOf = (kind: ListKind, node: Node) => isList(node) && node.attrs['kind'] === kind;
const isItem = (node: Node) => node.type.name === 'list_item';

/** The selected items of the innermost list that holds the whole selection. */
const selectedItems = ({ selection: { $from, $to } }: EditorState): NodeRange | null =>
  $from.blockRange($to, isList);

/** The selected blocks that can be an item. A divider or a table stays between two lists. */
const selectedBlocks = ({ schema, selection: { $from, $to } }: EditorState) => {
  const { contentMatch } = schema.nodes['list_item'];
  const range = $from.blockRange($to);
  const blocks: { node: Node; pos: number }[] = [];
  if (range) {
    let pos = range.start;
    for (let index = range.startIndex; index < range.endIndex; index++) {
      const node = range.parent.child(index);
      if (!node.isLeaf && contentMatch.matchType(node.type)) blocks.push({ node, pos });
      pos += node.nodeSize;
    }
  }
  return { range, blocks };
};

/** Whether everything selected is in a list of this kind. */
export const isInList = (kind: ListKind) =>
  inEveryCell((state) => {
    const items = selectedItems(state);
    if (items) return items.parent.attrs['kind'] === kind;
    const { blocks } = selectedBlocks(state);
    return blocks.length > 0 && blocks.every(({ node }) => isListOf(kind, node));
  });

/**
 * Makes each selected block an item. In a list it changes the kind, and in a list of
 * this kind it takes the selected items out.
 */
export const toggleList = (kind: ListKind): Command =>
  toggleInCells(toggleItems(kind), isInList(kind));

const toggleItems =
  (kind: ListKind): Command =>
  (state, dispatch) => {
    const items = selectedItems(state);
    if (items) {
      const { tr } = state;
      if (items.parent.attrs['kind'] === kind) {
        // An item of an inner list goes through the outer ones.
        while (runOn(tr, liftListItem(state.schema.nodes['list_item'])));
      } else {
        // An attribute, so Yjs keeps the list and what someone else types in it.
        tr.setNodeAttribute(items.start - before(items), 'kind', kind);
      }
      dispatch?.(tr.scrollIntoView());
      return true;
    }
    return toggleBlocks(kind)(state, dispatch);
  };

/** Makes each selected block an item, or takes them out when all are lists of this kind. */
const toggleBlocks =
  (kind: ListKind): Command =>
  (state, dispatch) => {
    const { range, blocks } = selectedBlocks(state);
    const { list } = state.schema.nodes;
    if (!range || !blocks.length) return false;
    if (!range.parent.canReplaceWith(range.startIndex, range.endIndex, list)) return false;
    if (!dispatch) return true;

    const { tr } = state;
    const remove = blocks.every(({ node }) => isListOf(kind, node));
    // From the last to the first, so that the positions of those still to come stay right.
    for (const { node, pos } of blocks.reverse()) {
      if (remove) unwrapList(tr, pos, node);
      else if (isList(node)) tr.setNodeAttribute(pos, 'kind', kind);
      else wrapInItem(tr, pos, node, { kind });
    }
    if (!remove) joinLists(tr, range.start, tr.mapping.map(range.end));
    dispatch(tr.scrollIntoView());
    return true;
  };

/**
 * For the slash menu: makes the empty paragraph with the cursor a list. At the start of
 * an item it changes the kind of the list, and further down it starts an inner one.
 */
export const insertList =
  (kind: ListKind): Command =>
  (state, dispatch) => {
    const $cursor = cursorInItem(state);
    if (!$cursor || $cursor.index(-1) > 0) return toggleBlocks(kind)(state, dispatch);
    return !isListOf(kind, $cursor.node(-2)) && toggleList(kind)(state, dispatch);
  };

/** The distance from the first selected item back to the start of its list. */
const before = ({ parent, startIndex }: NodeRange): number => {
  let size = 1;
  for (let index = 0; index < startIndex; index++) size += parent.child(index).nodeSize;
  return size;
};

/** Puts a block in a list of one item. The list has its own indent, so the block loses its. */
export function wrapInItem(
  tr: Transaction,
  pos: number,
  block: Node,
  attrs: Attrs,
  itemAttrs: Attrs | null = null,
): void {
  const { list, list_item: item } = block.type.schema.nodes;
  const end = pos + block.nodeSize;
  const around = new Slice(Fragment.from(list.create(attrs, item.create(itemAttrs))), 0, 0);
  tr.step(new ReplaceAroundStep(pos, end, pos, end, around, 2, true));
  if (block.attrs['indent']) tr.setNodeAttribute(pos + 2, 'indent', null);
}

/** Puts what the items of a list hold in the place of the list. */
function unwrapList(tr: Transaction, start: number, list: Node): void {
  let pos = start + list.nodeSize - 1;
  let size = list.nodeSize;
  for (let index = list.childCount - 1; index > 0; index--) {
    pos -= list.child(index).nodeSize;
    tr.delete(pos - 1, pos + 1);
    size -= 2;
  }
  const end = start + size;
  tr.step(new ReplaceAroundStep(start, end, start + 2, end - 2, Slice.empty, 0, true));
}

/** Joins lists of the same kind that touch, from one position to another beside it. */
function joinLists(tr: Transaction, from: number, to: number): void {
  const joints: number[] = [];
  for (let pos = from; pos <= to;) {
    const { nodeBefore, nodeAfter } = tr.doc.resolve(pos);
    if (
      isList(nodeBefore) &&
      isList(nodeAfter) &&
      nodeBefore.attrs['kind'] === nodeAfter.attrs['kind']
    ) {
      joints.push(pos);
    }
    pos += nodeAfter?.nodeSize ?? Infinity;
  }
  for (const pos of joints.reverse()) if (canJoin(tr.doc, pos)) tr.join(pos);
}

/** The cursor, when it is in a block directly inside an item. */
const cursorInItem = ({ selection }: EditorState): ResolvedPos | null => {
  const $cursor = selection instanceof TextSelection ? selection.$cursor : null;
  return $cursor && $cursor.depth > 1 && isItem($cursor.node(-1)) ? $cursor : null;
};

/** Enter: a new item, and out of the list from an empty one. */
export const splitItem: Command = (state, dispatch) => {
  const type = state.schema.nodes['list_item'];
  const { $from, $to } = state.selection;
  if ($from.depth < 2 || !isItem($from.node(-1))) return false;

  if (!$from.sameParent($to)) {
    if (!(state.selection instanceof TextSelection)) return false;
    const tr = state.tr.deleteSelection();
    runOn(tr, splitItem);
    dispatch?.(tr.scrollIntoView());
    return true;
  }

  const item = $from.node(-1);
  const isEmpty = $from.parent.content.size === 0;
  if (isEmpty && item.childCount === 1) return liftListItem(type)(state, dispatch);
  if (isEmpty && $from.indexAfter(-1) === item.childCount) {
    dispatch?.(state.tr.split($from.before(), 1, [{ type }]).scrollIntoView());
    return true;
  }

  // At the start, the new empty item goes above. What was checked stays with its text.
  const isAtStart = $to.pos === $from.start(-1) + 1;
  const attrs = isAtStart ? item.attrs : { checked: false };
  return splitListItemKeepMarks(type, attrs)(
    state,
    dispatch &&
      ((tr) => {
        if (isAtStart && item.attrs['checked']) {
          tr.setNodeAttribute($from.before(-1), 'checked', false);
        }
        dispatch(tr);
      }),
  );
};

/** Moves the selected items into a list under the item above them. */
export const indentItem: Command = (state, dispatch) => {
  const items = selectedItems(state);
  if (!items) return false;
  const sink = sinkListItem(state.schema.nodes['list_item']);
  if (!sink(state)) return false;
  const above = items.parent.child(items.startIndex - 1).lastChild;
  return sink(
    state,
    dispatch &&
      ((tr) => {
        // A new inner list is created without the kind of the outer one.
        if (!isList(above)) {
          tr.setNodeAttribute(tr.mapping.map(items.start) - 1, 'kind', items.parent.attrs['kind']);
        }
        dispatch(tr);
      }),
  );
};

/** Moves the selected items one level up, and out of the list from the first level. */
export const outdentItem: Command = (state, dispatch) =>
  selectedItems(state) !== null && liftListItem(state.schema.nodes['list_item'])(state, dispatch);

/** Keeps a key such as Tab in the list, also when there is nothing to do. */
export const stayInList =
  (command: Command): Command =>
  (state, dispatch, view) =>
    command(state, dispatch, view) || selectedItems(state) !== null;

/** Checks the selected tasks, or unchecks them when all are checked. */
export const toggleTask: Command = (state, dispatch) => {
  const items = selectedItems(state);
  if (items?.parent.attrs['kind'] !== 'task') return false;
  if (!dispatch) return true;
  const { parent, startIndex, endIndex, start } = items;
  const selected = parent.children.slice(startIndex, endIndex);
  const checked = !selected.every((item) => item.attrs['checked']);
  const { tr } = state;
  let pos = start;
  for (const item of selected) {
    tr.setNodeAttribute(pos, 'checked', checked);
    pos += item.nodeSize;
  }
  dispatch(tr);
  return true;
};

/** Backspace at the start of an item takes it one level up, as Shift+Tab does. */
const leaveItem: Command = (state, dispatch) => {
  const $cursor = cursorInItem(state);
  if (!$cursor || $cursor.parentOffset > 0 || $cursor.index(-1) > 0) return false;
  return outdentItem(state, dispatch);
};

/**
 * Backspace right after a list continues its last item. ProseMirror would make the
 * block an item again, so a second Backspace would undo the first.
 */
const joinListAbove: Command = (state, dispatch, view) => {
  const { selection } = state;
  const $cursor = selection instanceof TextSelection ? selection.$cursor : null;
  if (!$cursor || $cursor.parentOffset > 0 || $cursor.depth === 0) return false;
  if (!isList(state.doc.resolve($cursor.before()).nodeBefore)) return false;
  return joinTextblockBackward(
    state,
    dispatch &&
      ((tr) => {
        // The lists above and below are neighbors now.
        const { $from } = tr.selection;
        const above = $from.node($cursor.depth);
        if (isList(above)) {
          const end = $from.after($cursor.depth);
          joinLists(tr, end, end);
        }
        dispatch(tr);
      }),
    view,
  );
};

export const backspaceInList = chainCommands(leaveItem, joinListAbove);

/** Delete at the end of an item continues it with the text of the next one. */
export const deleteInList: Command = (state, dispatch, view) =>
  cursorInItem(state) !== null && joinTextblockForward(state, dispatch, view);
