import { TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state';
import { asOwnUndoStep } from '../../undo-step';
import { Finder, type Match, type SearchQuery } from './finder';
import { change, currentMatch, firstFrom, searchKey, searchOf } from './search-state';

/** Longer selected text is not what people look for. */
const MAX_FROM_SELECTION = 200;

const select = (tr: Transaction, { from, to }: Match): Transaction =>
  tr.setSelection(TextSelection.create(tr.doc, from, to));

/** Selected text is most likely what the person looks for. */
function textToFind({ selection, doc }: EditorState): string {
  const { from, to, $from, $to } = selection;
  if (!(selection instanceof TextSelection) || !$from.sameParent($to)) return '';
  if (to - from > MAX_FROM_SELECTION) return '';
  const text = doc.textBetween(from, to, '\n', '\n');
  return text.includes('\n') ? '' : text;
}

/** Opens the bar, or puts the focus in it again. */
export const openSearch =
  (mode: 'find' | 'replace'): Command =>
  (state, dispatch) => {
    const search = searchKey.getState(state);
    if (!search) return false;
    // A match can be written in another case than the query.
    const text = currentMatch(state) < 0 ? textToFind(state) : '';
    const finder = text ? new Finder({ ...search.query, text }) : search.finder;
    // Ctrl+F doesn't take the replacing away again.
    dispatch?.(
      change(state.tr, {
        mode: mode === 'find' && search.mode ? search.mode : mode,
        finder,
        opens: true,
      }),
    );
    return true;
  };

/** Shows or hides the part of the open bar that replaces. */
export const showReplace =
  (isShown: boolean): Command =>
  (state, dispatch) => {
    if (!searchOf(state)?.mode) return false;
    dispatch?.(change(state.tr, { mode: isShown ? 'replace' : 'find' }));
    return true;
  };

export const closeSearch: Command = (state, dispatch) => {
  if (!searchOf(state)?.mode) return false;
  dispatch?.(change(state.tr, { mode: null }));
  return true;
};

export const toggleSearch: Command = (state, dispatch) =>
  (searchOf(state)?.mode ? closeSearch : openSearch('find'))(state, dispatch);

/** Looks for another text, and goes to the first match from the cursor on. */
export const setSearch =
  (query: SearchQuery): Command =>
  (state, dispatch) => {
    if (!searchOf(state)?.mode) return false;
    const finder = new Finder(query);
    const matches = finder.find(state.doc);
    const match = matches[firstFrom(matches, state.selection.from)] ?? matches[0];
    const tr = change(state.tr, { finder, shows: !!match });
    dispatch?.(match ? select(tr, match) : tr);
    return true;
  };

const goTo =
  (choose: (matches: readonly Match[], state: EditorState) => Match | undefined): Command =>
  (state, dispatch) => {
    const matches = searchOf(state)?.matches ?? [];
    if (!matches.length) return false;
    // After the last one comes the first one again.
    const match = choose(matches, state)!;
    dispatch?.(select(change(state.tr, { shows: true }), match));
    return true;
  };

export const findNext: Command = goTo((matches, state) => {
  const { from, to, empty } = state.selection;
  return matches[firstFrom(matches, empty ? from : to)] ?? matches[0];
});

export const findPrevious: Command = goTo(
  (matches, { selection }) => matches[firstFrom(matches, selection.from) - 1] ?? matches.at(-1),
);

/** Puts a text in the place of a match. It looks like the first letter it replaces. */
function put(tr: Transaction, { from, to }: Match, text: string): void {
  const { schema } = tr.doc.type;
  if (text) tr.replaceWith(from, to, schema.text(text, tr.doc.resolve(from).nodeAfter!.marks));
  else tr.delete(from, to);
}

/** Replaces the selected match and goes to the next one. Without one, it only goes there. */
export const replaceMatch =
  (text: string): Command =>
  (state, dispatch, view) => {
    const search = searchKey.getState(state);
    const match = search?.matches[currentMatch(state)];
    if (!search || !match) return findNext(state, dispatch, view);
    if (!dispatch) return true;
    const tr = change(asOwnUndoStep(state.tr), { shows: true });
    put(tr, match, text);
    const end = match.from + text.length;
    const matches = search.finder.find(tr.doc);
    // Not the new text itself, which can hold the query too.
    const next = matches[firstFrom(matches, end)] ?? matches[0];
    dispatch(select(tr, next ?? { from: end, to: end }));
    return true;
  };

/** Replaces every match. Undo takes all of it back at once. */
export const replaceAllMatches =
  (text: string): Command =>
  (state, dispatch) => {
    const matches = searchOf(state)?.matches ?? [];
    if (!matches.length) return false;
    if (!dispatch) return true;
    const tr = asOwnUndoStep(state.tr);
    // From the end, so that the places before stay right.
    for (let at = matches.length - 1; at >= 0; at--) put(tr, matches[at]!, text);
    dispatch(tr);
    return true;
  };
