import type { CodeLanguage } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type * as Highlighter from './highlighter';

/** Longer code gets its new colors when the typing pauses, so that each key stays fast. */
const MAX_WHILE_TYPING = 1_500;
const PAUSE_MS = 250;
/** Longer code stays in one color. It would hold up the page. */
const MAX_LENGTH = 50_000;
const SCROLL_MS = 100;

/** A part of the code, from one letter to another. */
type Part = readonly [from: number, to: number];
const ALL: Part = [0, Infinity];

type Token = Highlighter.Token;

interface Painted {
  readonly node: Node;
  readonly tokens: readonly Token[];
  /** False while the colors of an earlier text are shown. */
  readonly done: boolean;
  /** Only this part has colors: what is on the screen, and some more. */
  readonly part: Part;
  readonly texts: readonly Text[];
  readonly ranges: readonly (readonly [Highlight, StaticRange])[];
}

let highlighter: typeof Highlighter | null = null;

/** The browser has one list of colors for the page, also with several editors on it. */
const highlightOf = (kind: Token['kind']): Highlight => {
  const name = `nib-token-${kind}`;
  let highlight = CSS.highlights.get(name);
  if (!highlight) CSS.highlights.set(name, (highlight = new Highlight()));
  return highlight;
};

/** The same colors after a change, until there are new ones. */
const moveTokens = (tokens: readonly Token[], before: Node, after: Node): readonly Token[] => {
  const start = before.content.findDiffStart(after.content);
  const end = before.content.findDiffEnd(after.content);
  if (start === null || !end) return tokens;
  // "aa" to "aaa" can be a letter more at either end. Count it once.
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const [from, to] = [start, end.a + overlap];
  const moved = end.b - end.a;
  return tokens
    .map((token) => ({
      ...token,
      from: token.from < from ? token.from : Math.max(token.from, to) + moved,
      to: token.to <= from ? token.to : token.to < to ? from : token.to + moved,
    }))
    .filter((token) => token.from < token.to);
};

const textsOf = (block: Element): Text[] => {
  const code = block.querySelector('code');
  if (!code) return [];
  const walker = block.ownerDocument.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!text.parentElement?.closest('.ProseMirror-widget')) texts.push(text);
  }
  return texts;
};

/** The first letter that is not above a height on the screen. */
const letterAt = (texts: readonly Text[], y: number): number => {
  const range = document.createRange();
  const isAbove = (offset: number) => {
    // A line break has no place of its own in some browsers. The letter before it has.
    for (let at = offset; at >= 0; at--) {
      let rest = at;
      const text = texts.find((one) => rest < one.length || ((rest -= one.length), false));
      if (!text) continue;
      range.setStart(text, rest);
      range.setEnd(text, rest + 1);
      const { bottom, height } = range.getBoundingClientRect();
      if (height) return bottom < y;
    }
    return true;
  };
  let from = 0;
  let to = texts.reduce((sum, { length }) => sum + length, 0);
  while (from < to) {
    const middle = Math.floor((from + to) / 2);
    if (isAbove(middle)) from = middle + 1;
    else to = middle;
  }
  return from;
};

/** What is on the screen, with one more screen above and below for scrolling. */
const visiblePart = (block: Element, texts: readonly Text[]): Part => {
  const { top, bottom, height } = block.getBoundingClientRect();
  const [first, last] = [-innerHeight, 2 * innerHeight];
  if (!height || (top >= first && bottom <= last)) return ALL;
  if (bottom < first || top > last) return [0, 0];
  return [letterAt(texts, first), letterAt(texts, last)];
};

const rangesOf = (texts: readonly Text[], tokens: readonly Token[]): Painted['ranges'] => {
  const ranges: [Highlight, StaticRange][] = [];
  let index = 0;
  let start = 0;
  for (const { from, to, kind } of tokens) {
    while (index < texts.length && start + texts[index]!.length <= from) {
      start += texts[index++]!.length;
    }
    // A piece can go on in the next text.
    for (let i = index, at = start; i < texts.length && at < to; at += texts[i++]!.length) {
      const text = texts[i]!;
      ranges.push([
        highlightOf(kind),
        new StaticRange({
          startContainer: text,
          startOffset: Math.max(0, from - at),
          endContainer: text,
          endOffset: Math.min(text.length, to - at),
        }),
      ]);
    }
  }
  return ranges;
};

/**
 * Colors the code with the highlights of the browser. They are only painted: nothing is
 * added to the document or the page, where every key would pay for each colored word.
 */
class Painter {
  private blocks = new Map<Element, Painted>();
  private timer?: ReturnType<typeof setTimeout>;
  private lookTimer?: ReturnType<typeof setTimeout>;
  private isLoading = false;
  private destroyed = false;

  constructor(private readonly view: EditorView) {
    this.paint(false);
    // What scrolls can be any element around the editor.
    document.addEventListener('scroll', this.look, { capture: true, passive: true });
    window.addEventListener('resize', this.look);
    window.addEventListener('beforeprint', this.showAll);
    window.addEventListener('afterprint', this.look);
  }

  update(_view: EditorView, before: { readonly doc: Node }): void {
    const isDrawn = [...this.blocks.values()].every(({ texts }) =>
      texts.every((text) => text.isConnected),
    );
    if (before.doc !== this.view.state.doc || !isDrawn) this.paint(false);
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.timer);
    clearTimeout(this.lookTimer);
    document.removeEventListener('scroll', this.look, { capture: true });
    window.removeEventListener('resize', this.look);
    window.removeEventListener('beforeprint', this.showAll);
    window.removeEventListener('afterprint', this.look);
    for (const block of this.blocks.values()) this.clear(block);
  }

  /** Soon colors what is on the screen now. Not at once, as that measures the page. */
  private readonly look = (): void => {
    this.lookTimer ??= setTimeout(() => {
      this.lookTimer = undefined;
      this.show(visiblePart);
    }, SCROLL_MS);
  };

  private readonly showAll = (): void => this.show(() => ALL);

  private show(partOf: typeof visiblePart): void {
    // Measure first, then paint, so that the browser runs its layout once.
    const parts = [...this.blocks].map(
      ([dom, block]) => [dom, block, partOf(dom, block.texts)] as const,
    );
    for (const [dom, block, part] of parts) {
      if (part[0] === block.part[0] && part[1] === block.part[1]) continue;
      this.clear(block);
      this.blocks.set(dom, this.addColors({ ...block, part }));
    }
  }

  private addColors(block: Omit<Painted, 'ranges'>): Painted {
    const [first, last] = block.part;
    const tokens = block.tokens.filter(({ from, to }) => to > first && from < last);
    const ranges = rangesOf(block.texts, tokens);
    for (const [highlight, range] of ranges) highlight.add(range);
    return { ...block, ranges };
  }

  private paint(all: boolean): void {
    clearTimeout(this.timer);
    const blocks = new Map<Element, Painted>();
    this.view.state.doc.descendants((node, pos) => {
      const dom = node.type.name === 'code_block' && this.view.nodeDOM(pos);
      if (dom instanceof Element) blocks.set(dom, this.paintBlock(dom, node, all));
      return !node.isTextblock;
    });
    for (const [dom, block] of this.blocks) {
      if (blocks.get(dom) !== block) this.clear(block);
    }
    const isNew = [...blocks.keys()].some((dom) => !this.blocks.has(dom));
    this.blocks = blocks;
    if (all || isNew) this.look();
    if ([...blocks.values()].every(({ done }) => done)) return;
    if (highlighter) this.timer = setTimeout(() => this.paint(true), PAUSE_MS);
    else void this.load();
  }

  private paintBlock(dom: Element, node: Node, all: boolean): Painted {
    const was = this.blocks.get(dom);
    const texts = textsOf(dom);
    const isSame = was?.node === node;
    const isDrawn = was?.texts.length === texts.length && texts.every((t, i) => t === was.texts[i]);
    if (was && isSame && isDrawn && (was.done || !all)) return was;

    const { tokens, done } =
      was && isSame && (was.done || !all) ? was : this.tokensOf(node, all, was);
    return this.addColors({ node, tokens, done, texts, part: was?.part ?? ALL });
  }

  private tokensOf(node: Node, all: boolean, was?: Painted): Pick<Painted, 'tokens' | 'done'> {
    const language: CodeLanguage | null = node.attrs['language'];
    const length = node.content.size;
    if (!language || !length || length > MAX_LENGTH) return { tokens: [], done: true };
    const isSameLanguage = was?.node.attrs['language'] === language;
    if (!highlighter || (!all && was && isSameLanguage && length > MAX_WHILE_TYPING)) {
      return { tokens: was ? moveTokens(was.tokens, was.node, node) : [], done: false };
    }
    return { tokens: highlighter.findTokens(node.textContent, language), done: true };
  }

  private clear({ ranges }: Painted): void {
    for (const [highlight, range] of ranges) highlight.delete(range);
  }

  private async load(): Promise<void> {
    if (this.isLoading) return;
    this.isLoading = true;
    try {
      highlighter = await import('./highlighter');
    } catch {
      // Without a connection the code stays in one color. The next change tries again.
      return;
    } finally {
      this.isLoading = false;
    }
    if (!this.destroyed) this.paint(true);
  }
}

/** Colors the code, in browsers that can. In others it has one color. */
export const codeColors = () =>
  new Plugin({
    view: (view) => (typeof CSS !== 'undefined' && 'highlights' in CSS ? new Painter(view) : {}),
  });
