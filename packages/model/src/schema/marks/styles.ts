import type { AttributeSpec, MarkSpec } from 'prosemirror-model';
import { HIGHLIGHT_COLORS, nearestTextColor, TEXT_COLORS } from './colors';

/** Fonts stored by name. The last six stand for the fonts of Word with the same letter widths. */
export const FONTS = [
  'plex-sans',
  'plex-serif',
  'plex-mono',
  'arial',
  'calibri',
  'cambria',
  'courier-new',
  'georgia',
  'times-new-roman',
] as const;
export type Font = (typeof FONTS)[number];

/** In points, as in Word, which also has half points. */
export const FONT_SIZES = { min: 6, max: 96 } as const;
export const isFontSize = (size: unknown): size is number =>
  typeof size === 'number' &&
  size >= FONT_SIZES.min &&
  size <= FONT_SIZES.max &&
  Number.isInteger(size * 2);

/** An attribute that holds one of these names. Any other counts as unknown content. */
const oneOf = (names: readonly string[]): AttributeSpec => ({
  default: names[0],
  validate: (name) => {
    if (!names.includes(name)) throw new RangeError('Unknown name.');
  },
});

/** Reads the name nib0 itself wrote. Styles use that name too, so no value reaches them unchecked. */
const named = (tag: string, data: string, attr: string, names: readonly string[]) => ({
  tag: `${tag}[data-${data}]`,
  getAttrs: (element: { getAttribute(name: string): string | null }) => {
    const name = element.getAttribute(`data-${data}`);
    return name !== null && names.includes(name) && { [attr]: name };
  },
});

export const fontFamily: MarkSpec = {
  attrs: { font: oneOf(FONTS) },
  parseDOM: [named('span', 'font', 'font', FONTS)],
  toDOM: ({ attrs }) => ['span', { 'data-font': attrs['font'] }, 0],
};

export const fontSize: MarkSpec = {
  attrs: {
    size: {
      default: 11,
      validate: (size) => {
        if (!isFontSize(size)) throw new RangeError('Not a size text can have.');
      },
    },
  },
  // Only nib0's own. The paste cleanup writes sizes from other programs like this.
  parseDOM: [
    {
      tag: 'span[data-size]',
      getAttrs: (element) => {
        const size = Number(element.getAttribute('data-size'));
        return isFontSize(size) && { size };
      },
    },
  ],
  toDOM: ({ attrs: { size } }) => [
    'span',
    isFontSize(size) ? { 'data-size': size, style: `font-size: ${size}pt` } : {},
    0,
  ],
};

export const highlight: MarkSpec = {
  attrs: { color: oneOf(HIGHLIGHT_COLORS) },
  parseDOM: [named('mark', 'color', 'color', HIGHLIGHT_COLORS), { tag: 'mark' }],
  toDOM: ({ attrs }) => ['mark', { 'data-color': attrs['color'] }, 0],
};

export const textColor: MarkSpec = {
  attrs: { color: oneOf(TEXT_COLORS) },
  parseDOM: [
    named('span', 'color', 'color', TEXT_COLORS),
    {
      style: 'color',
      getAttrs: (value) => {
        const color = nearestTextColor(value);
        return color !== null && { color };
      },
    },
  ],
  toDOM: ({ attrs }) => ['span', { 'data-color': attrs['color'] }, 0],
};

export const small: MarkSpec = { parseDOM: [{ tag: 'small' }], toDOM: () => ['small', 0] };

/**
 * Subscript and superscript don't exclude each other here, for the reason inline code
 * doesn't. The commands of the editor remove the other one.
 */
export const subscript: MarkSpec = {
  parseDOM: [{ tag: 'sub' }, { style: 'vertical-align=sub' }],
  toDOM: () => ['sub', 0],
};
export const superscript: MarkSpec = {
  parseDOM: [{ tag: 'sup' }, { style: 'vertical-align=super' }],
  toDOM: () => ['sup', 0],
};
