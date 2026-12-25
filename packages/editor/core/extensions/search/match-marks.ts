import type { Node } from 'prosemirror-model';
import { Plugin, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { Match, SearchQuery } from './finder';
import { currentMatch, searchOf } from './search-state';

type Name = 'nib-match' | 'nib-match-current';

/** The matches in one block. Without ranges it is far from what is on the screen. */
interface Marked {
  readonly node: Node;
  readonly query: SearchQuery;
  readonly ranges: readonly StaticRange[] | null;
}

/** ProseMirror can draw a block again without a change in it. */
const isConnected = ({ ranges }: Marked): boolean =>
  (ranges ?? []).every(
    ({ startContainer, endContainer }) => startContainer.isConnected && endContainer.isConnected,
  );

/** The browser has one list of highlights for the page, also with several editors on it. */
const highlightOf = (name: Name): Highlight => {
  let highlight = CSS.highlights.get(name);
  if (!highlight) CSS.highlights.set(name, (highlight = new Highlight()));
  return highlight;
};

/** The element that scrolls the text, or null for the window. */
const scrollerOf = (element: Element): Element | null => {
  let box = element.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  return box;
};

/**
 * Marks the matches with the highlights of the browser. They are only painted: nothing
 * is added to the document or the page. Only blocks on the screen, and a screen above and
 * below it, have marks. With thousands of them the browser would need too long for each key.
 */
class Marker {
  private blocks = new Map<Element, Marked>();
  private current: StaticRange | null = null;
  private watcher: IntersectionObserver | null = null;
  private readonly near = new Set<Element>();

  constructor(private readonly view: EditorView) {
    highlightOf('nib-match-current').priority = 1;
  }

  update(_view: EditorView, before: EditorState): void {
    const { state } = this.view;
    const matches = searchOf(state)?.matches ?? [];
    if (!matches.length && !this.blocks.size && !this.current) return;
    if (before.doc !== state.doc || searchOf(before)?.matches !== matches || !this.isDrawn()) {
      this.mark();
    }
    this.markCurrent(matches[currentMatch(state)]);
  }

  destroy(): void {
    this.watcher?.disconnect();
    for (const block of this.blocks.values()) this.clear(block);
    this.markCurrent(undefined);
  }

  private isDrawn(): boolean {
    return [...this.blocks.values()].every(isConnected);
  }

  private mark(): void {
    const { state } = this.view;
    const { query, matches } = searchOf(state)!;
    const blocks = new Map<Element, Marked>();
    let at = 0;
    while (at < matches.length) {
      const $from = state.doc.resolve(matches[at]!.from);
      const start = at;
      const end = $from.end();
      while (at < matches.length && matches[at]!.from < end) at++;
      const dom = this.view.nodeDOM($from.before());
      if (!(dom instanceof Element)) continue;
      const was = this.blocks.get(dom);
      if (!was) this.watch(dom);
      const node = $from.parent;
      const isNear = this.near.has(dom);
      const isSame =
        was?.node === node && was.query === query && !!was.ranges === isNear && isConnected(was);
      if (isSame) {
        blocks.set(dom, was);
        continue;
      }
      const ranges = isNear ? matches.slice(start, at).map((match) => this.rangeOf(match)) : null;
      blocks.set(dom, { node, query, ranges });
    }

    const highlight = highlightOf('nib-match');
    for (const [dom, block] of this.blocks) {
      if (blocks.get(dom) !== block) this.clear(block);
      if (blocks.has(dom)) continue;
      this.watcher?.unobserve(dom);
      this.near.delete(dom);
    }
    for (const [dom, block] of blocks) {
      if (this.blocks.get(dom) === block) continue;
      for (const range of block.ranges ?? []) highlight.add(range);
    }
    this.blocks = blocks;
  }

  /** The browser says when a block comes near the screen, without measuring the page each time. */
  private watch(dom: Element): void {
    this.watcher ??= new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting && this.blocks.has(target)) this.near.add(target);
          else this.near.delete(target);
        }
        this.mark();
      },
      { root: scrollerOf(this.view.dom), rootMargin: '100% 0px' },
    );
    this.watcher.observe(dom);
  }

  private markCurrent(match: Match | undefined): void {
    const highlight = highlightOf('nib-match-current');
    if (this.current) highlight.delete(this.current);
    this.current = match ? this.rangeOf(match) : null;
    if (this.current) highlight.add(this.current);
  }

  private rangeOf({ from, to }: Match): StaticRange {
    const start = this.view.domAtPos(from, 1);
    const end = this.view.domAtPos(to, -1);
    return new StaticRange({
      startContainer: start.node,
      startOffset: start.offset,
      endContainer: end.node,
      endOffset: end.offset,
    });
  }

  private clear({ ranges }: Marked): void {
    const highlight = highlightOf('nib-match');
    for (const range of ranges ?? []) highlight.delete(range);
  }
}

/** Marks what is found, in browsers that can. In others only the bar counts the matches. */
export const matchMarks = () =>
  new Plugin({
    view: (view) => (typeof CSS !== 'undefined' && 'highlights' in CSS ? new Marker(view) : {}),
  });
