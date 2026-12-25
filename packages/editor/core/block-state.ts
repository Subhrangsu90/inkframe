import type { Attrs, Node } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';

/** What paragraphs, headings and so on have in common. A block keeps it when its kind changes. */
const FORMATS = ['align', 'indent', 'line_spacing'] as const;
export type BlockFormat = (typeof FORMATS)[number];

const isKind = (node: Node, name: string, attrs: Attrs | null): boolean =>
  node.type.name === name &&
  Object.entries(attrs ?? {}).every(([attr, value]) => node.attrs[attr] === value);

/** Calls `visit` for each selected block that holds text, until it returns false. */
function eachSelectedBlock(
  { doc, selection }: EditorState,
  visit: (block: Node, pos: number) => boolean | void,
  skip?: (node: Node) => boolean,
): void {
  let more = true;
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!more || skip?.(node)) return false;
      if (!node.isTextblock) return true;
      more = visit(node, pos) !== false;
      return false;
    });
  }
}

/** Whether every paragraph, heading and so on in the selection is of this kind. */
export const hasOnlyBlocks =
  (name: string, attrs: Attrs | null = null) =>
  (state: EditorState): boolean => {
    let some = false;
    let all = true;
    eachSelectedBlock(state, (block) => {
      some = true;
      return (all = isKind(block, name, attrs));
    });
    return some && all;
  };

/** Whether all the selected blocks are code. Formats, links and menus have no place there. */
export function hasOnlyCode(state: EditorState): boolean {
  let some = false;
  let all = true;
  eachSelectedBlock(state, ({ type }) => {
    some = true;
    return (all = !!type.spec.code);
  });
  return some && all;
}

/** For keys that code uses in its own way, such as Enter in an item of a list. */
export const outsideCode =
  (command: Command): Command =>
  (state, dispatch, view) =>
    !state.selection.$from.parent.type.spec.code && command(state, dispatch, view);

/**
 * Reads what all the selected blocks have in common. Undefined when they differ. Many
 * buttons ask for one state, so it is remembered.
 */
export function sharedByBlocks<T>(read: (block: Node) => T) {
  const known = new WeakMap<EditorState, { value: T | undefined }>();
  const find = (state: EditorState): T | undefined => {
    let first: { value: T } | undefined;
    let same = true;
    eachSelectedBlock(state, (block) => {
      const value = read(block);
      first ??= { value };
      return (same = value === first.value);
    });
    return same ? first?.value : undefined;
  };
  return (state: EditorState): T | undefined => {
    let found = known.get(state);
    if (!found) known.set(state, (found = { value: find(state) }));
    return found.value;
  };
}

/** The alignment, indent and line spacing of a block, for the block that takes its place. */
export const formatOf = (block: Node): Attrs =>
  Object.fromEntries(FORMATS.map((name) => [name, block.attrs[name] ?? null]));

/** Makes each selected block a paragraph, a heading and so on, and keeps its format. */
export const setBlock =
  (name: string, attrs: Attrs | null = null): Command =>
  (state, dispatch) => {
    const type = state.schema.nodes[name];
    let applies = false;
    eachSelectedBlock(state, (block, pos) => {
      if (isKind(block, name, attrs)) return true;
      const $pos = state.doc.resolve(pos);
      const index = $pos.index();
      applies = block.type === type || $pos.parent.canReplaceWith(index, index + 1, type);
      return !applies;
    });
    if (!applies) return false;
    if (dispatch) {
      const { tr } = state;
      for (const { $from, $to } of state.selection.ranges) {
        tr.setBlockType($from.pos, $to.pos, type, (old) => ({ ...formatOf(old), ...attrs }));
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

/**
 * Changes one format of each selected block. It is an attribute, so what someone else
 * types there at the same moment is kept. Returns false when nothing would change.
 */
export const changeFormat =
  (
    name: BlockFormat,
    change: (value: unknown) => unknown,
    skip?: (node: Node) => boolean,
  ): Command =>
  (state, dispatch) => {
    const { tr } = state;
    eachSelectedBlock(
      state,
      (block, pos) => {
        if (!(name in block.attrs)) return true;
        const next = change(block.attrs[name]);
        if (next !== block.attrs[name]) tr.setNodeAttribute(pos, name, next);
        // One is enough to know that it applies.
        return !!dispatch || !tr.docChanged;
      },
      skip,
    );
    if (!tr.docChanged) return false;
    // The step forgets the font or color chosen for what is typed next.
    dispatch?.(tr.setStoredMarks(state.storedMarks).scrollIntoView());
    return true;
  };

/** For Enter: the new block has the alignment, indent and line spacing of the one before. */
export const keepingBlockFormat =
  (split: Command): Command =>
  (state, dispatch, view) =>
    split(
      state,
      dispatch &&
        ((tr) => {
          const before = state.selection.$from.parent;
          const { $from } = tr.selection;
          const { storedMarks } = tr;
          if (before.isTextblock && $from.parent.isTextblock) {
            for (const name of FORMATS) {
              const value = before.attrs[name] ?? null;
              if (name in $from.parent.attrs && $from.parent.attrs[name] !== value) {
                tr.setNodeAttribute($from.before(), name, value);
              }
            }
          }
          dispatch(tr.setStoredMarks(storedMarks));
        }),
      view,
    );

/** For keys the browser also uses, such as Ctrl+R: they never reach it, also when nothing changes. */
export const always =
  (command: Command): Command =>
  (state, dispatch, view) => {
    command(state, dispatch, view);
    return true;
  };
