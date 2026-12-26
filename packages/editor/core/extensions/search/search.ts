import { keydownHandler } from 'prosemirror-keymap';
import { Plugin, type Command } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { Finder } from './finder';
import { matchMarks } from './match-marks';
import { findNext, findPrevious, openSearch, toggleSearch } from './search-commands';
import { searchKey, searchOf, type Change, type SearchState } from './search-state';

const orOpen =
  (command: Command): Command =>
  (state, dispatch, view) => {
    const search = searchOf(state);
    if (!search?.mode) return openSearch('find')(state, dispatch, view);
    command(state, dispatch, view);
    // With no match either, or the browser would open its own search.
    return true;
  };

const searchShortcuts: Readonly<Record<string, Command>> = {
  'Mod-f': openSearch('find'),
  'Mod-h': openSearch('replace'),
  // On a Mac the other one hides the browser.
  'Shift-Meta-h': openSearch('replace'),
  'Mod-g': orOpen(findNext),
  'Shift-Mod-g': orOpen(findPrevious),
};

/** Runs the search key in this event, if it is one. For when the focus isn't in the text. */
export const pressSearchKey = keydownHandler({ ...searchShortcuts });

const NOTHING = new Finder({ text: '', matchCase: false });

/** Finds and replaces text. `<nib-find-bar>` is where people type what they look for. */
export const search = createExtension({
  name: 'search',
  shortcuts: searchShortcuts,
  plugins: () => [
    new Plugin<SearchState>({
      key: searchKey,
      state: {
        init: () => ({
          mode: null,
          finder: NOTHING,
          query: NOTHING.query,
          matches: [],
          opened: 0,
          shown: 0,
        }),
        apply(tr, before) {
          const meta = tr.getMeta(searchKey) as Change | undefined;
          if (!meta && !(tr.docChanged && before.mode)) return before;
          const { opens, shows, ...changes } = meta ?? {};
          const next = { ...before, ...changes };
          const isSame = !tr.docChanged && before.mode && before.finder === next.finder;
          return {
            ...next,
            query: next.finder.query,
            matches: !next.mode ? [] : isSame ? before.matches : next.finder.find(tr.doc),
            opened: before.opened + (opens ? 1 : 0),
            shown: before.shown + (shows ? 1 : 0),
          };
        },
      },
    }),
    matchMarks(),
  ],
  toolbar: [
    {
      name: 'search',
      label: 'Find and replace',
      icon: 'M21 21l-4.34-4.34M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
      group: 'find',
      shortcut: 'Mod-f',
      command: toggleSearch,
      isActive: (state) => !!searchOf(state)?.mode,
    },
  ],
});
