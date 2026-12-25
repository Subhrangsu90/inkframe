import type { NodeSpec } from 'prosemirror-model';

export const CALLOUT_KINDS = ['info', 'success', 'warning', 'danger'] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

const isKind = (value: unknown): value is CalloutKind =>
  CALLOUT_KINDS.includes(value as CalloutKind);

/** The names GitHub uses in Markdown, such as `[!TIP]`. */
const OTHER_NAMES: Readonly<Record<string, CalloutKind>> = {
  note: 'info',
  important: 'info',
  tip: 'success',
  caution: 'danger',
};

/** The kind with this name in Markdown, or null for a name that isn't one. */
export const toCalloutKind = (text: string): CalloutKind | null => {
  const name = text.toLowerCase();
  if (isKind(name)) return name;
  return Object.hasOwn(OTHER_NAMES, name) ? OTHER_NAMES[name] : null;
};

/** The parts of an HTML element used here. This package also runs on the server, without a DOM. */
interface HtmlElement {
  readonly dataset: Readonly<Record<string, string | undefined>>;
}

/**
 * A note that stands out. It holds blocks, as a quote does. The kind is an
 * attribute, so changing it is safe while someone else types in it.
 */
export const callout: NodeSpec = {
  group: 'block',
  content: 'block+',
  defining: true,
  attrs: {
    kind: {
      default: 'info',
      validate: (kind) => {
        if (!isKind(kind)) throw new RangeError('Unknown kind of callout.');
      },
    },
  },
  parseDOM: [
    {
      tag: 'div[data-callout]',
      getAttrs: ({ dataset }: HtmlElement) => ({
        kind: isKind(dataset['callout']) ? dataset['callout'] : 'info',
      }),
    },
  ],
  toDOM: ({ attrs: { kind } }) => [
    'div',
    { role: 'note', 'data-callout': isKind(kind) ? kind : 'info' },
    0,
  ],
};
