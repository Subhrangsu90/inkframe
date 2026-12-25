import type { MarkSpec } from 'prosemirror-model';

const MAX_LENGTH = 2048;
/** Only these can be opened. Everything else, such as `javascript:`, is refused. */
// eslint-disable-next-line no-control-regex
const SAFE = /^(?:https?:\/\/|mailto:|tel:)[^\s\u0000-\u001f\u007f]+$/i;

export const isSafeHref = (href: unknown): href is string =>
  typeof href === 'string' && href.length <= MAX_LENGTH && SAFE.test(href);

/** What a person typed or pasted as a safe address, or null when it can't be one. */
export function toSafeHref(text: string): string | null {
  const address = text.trim().replaceAll(' ', '%20');
  if (isSafeHref(address)) return address;
  let guess: string | null = null;
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(address)) guess = `mailto:${address}`;
  else if (/^[^\s@:/?#]+\.[^\s@:/?#.]{2,}(?::\d+)?(?:[/?#].*)?$/.test(address)) {
    guess = `https://${address}`;
  }
  return isSafeHref(guess) ? guess : null;
}

export const link: MarkSpec = {
  attrs: {
    href: {
      default: '',
      validate: (href) => {
        if (!isSafeHref(href)) throw new RangeError('Not an address a link can have.');
      },
    },
  },
  // Text typed right after a link is not a part of it.
  inclusive: false,
  parseDOM: [
    {
      tag: 'a[href]',
      getAttrs: (link) => {
        const href = link.getAttribute('href') ?? '';
        return isSafeHref(href) && { href };
      },
    },
  ],
  toDOM: ({ attrs: { href } }) => [
    'a',
    isSafeHref(href) ? { href, target: '_blank', rel: 'noopener noreferrer nofollow' } : {},
    0,
  ],
};
