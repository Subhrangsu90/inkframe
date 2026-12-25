import { PluginKey, type EditorState, type Transaction } from 'prosemirror-state';
import type { Finder, Match, SearchQuery } from './finder';

/** What `<nib-find-bar>` shows. */
export interface Search {
  /** Null while the bar is closed. The query stays for the next time. */
  readonly mode: 'find' | 'replace' | null;
  readonly query: SearchQuery;
  /** In the order of the document. Empty while the bar is closed. */
  readonly matches: readonly Match[];
  /** Goes up each time the bar is asked for, also when it is open already. */
  readonly opened: number;
  /** Goes up each time a match is chosen, so that the page can scroll to it. */
  readonly shown: number;
}

export interface SearchState extends Search {
  readonly finder: Finder;
}

export type Change = Partial<Pick<SearchState, 'mode' | 'finder'>> & {
  readonly opens?: boolean;
  readonly shows?: boolean;
};

export const searchKey = new PluginKey<SearchState>('nib-search');
export const change = (tr: Transaction, meta: Change) => tr.setMeta(searchKey, meta);

/** Null when the editor has no `search` extension. */
export const searchOf = (state: EditorState): Search | null => searchKey.getState(state) ?? null;

/** Which match is selected, counted from 0, or -1. */
export function currentMatch(state: EditorState): number {
  const { from, to } = state.selection;
  const matches = searchOf(state)?.matches ?? [];
  const at = firstFrom(matches, from);
  return matches[at]?.from === from && matches[at].to === to ? at : -1;
}

/** The first match that starts at a place or after it. There can be thousands. */
export function firstFrom(matches: readonly Match[], pos: number): number {
  let from = 0;
  let to = matches.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (matches[middle]!.from < pos) from = middle + 1;
    else to = middle;
  }
  return from;
}
