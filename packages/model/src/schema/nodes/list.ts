import type { NodeSpec } from 'prosemirror-model';

export const LIST_KINDS = ['bullet', 'ordered', 'task'] as const;
export type ListKind = (typeof LIST_KINDS)[number];

/** The highest number a list in Word can start with. */
const MAX_START = 32_767;
const isStart = (start: number) => Number.isInteger(start) && start >= 0 && start <= MAX_START;

/** The parts of an HTML element used here. This package also runs on the server, without a DOM. */
interface Element {
  matches(selector: string): boolean;
  querySelector(selector: string): { hasAttribute(name: string): boolean } | null;
  getAttribute(name: string): string | null;
}
interface HtmlElement extends Element {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  readonly children: ArrayLike<Element>;
}

const CHECKBOX = ':scope > input[type=checkbox], :scope > :is(label, p) > input[type=checkbox]';

/** Its own `data-kind`, a checklist from Google Docs, or one from GitHub. */
const isTaskList = (list: HtmlElement): boolean =>
  list.dataset['kind'] === 'task' ||
  Array.from(list.children).some(
    (item) => item.matches('[role=checkbox]') || item.querySelector(CHECKBOX),
  );

const isChecked = (item: HtmlElement): boolean =>
  item.dataset['checked'] === 'true' ||
  item.getAttribute('aria-checked') === 'true' ||
  !!item.querySelector(CHECKBOX)?.hasAttribute('checked');

/**
 * A bullet, numbered or task list. One node with a kind, not three nodes: Yjs can't
 * rename a block, so another node would replace the whole list, and with it what
 * someone else types in it (decision 0014).
 */
export const list: NodeSpec = {
  group: 'block',
  content: 'list_item+',
  attrs: {
    kind: {
      default: 'bullet',
      validate: (kind) => {
        if (!LIST_KINDS.includes(kind)) throw new RangeError('Unknown kind of list.');
      },
    },
    /** The first number. Kept for the other kinds, which don't show it. */
    start: {
      default: 1,
      validate: (start) => {
        if (!isStart(start)) throw new RangeError('Not a number a list can start with.');
      },
    },
  },
  parseDOM: [
    { tag: 'ul', getAttrs: (list) => ({ kind: isTaskList(list) ? 'task' : 'bullet' }) },
    {
      tag: 'ol',
      getAttrs: (list) => {
        const start = Number(list.getAttribute('start') ?? 1);
        return { kind: isTaskList(list) ? 'task' : 'ordered', start: isStart(start) ? start : 1 };
      },
    },
  ],
  toDOM: ({ attrs: { kind, start } }) => {
    if (kind === 'ordered') return ['ol', start === 1 ? {} : { start }, 0];
    return ['ul', kind === 'task' ? { 'data-kind': 'task' } : {}, 0];
  },
};

/**
 * Holds blocks, so an item can have several paragraphs and further lists. Any block
 * can come first: with a stricter rule, two people's edits together could make an
 * item that is not valid, and the Yjs binding deletes those.
 */
export const listItem: NodeSpec = {
  content: 'block+',
  defining: true,
  attrs: {
    /** Kept for the other kinds of list, which don't show it. */
    checked: { default: false, validate: 'boolean' },
  },
  parseDOM: [{ tag: 'li', getAttrs: (item) => ({ checked: isChecked(item) }) }],
  toDOM: ({ attrs }) => ['li', attrs['checked'] ? { 'data-checked': 'true' } : {}, 0],
};
