import type { AttributeSpec, Attrs } from 'prosemirror-model';

/** Text without one of these is at the left. */
export const ALIGNMENTS = ['center', 'right', 'justify'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/** In points, so that print and Word files match the screen. */
export const INDENT = { step: 36, max: 288 } as const;

/** As in Word: how many times the height of a line of this text. */
export const LINE_SPACINGS = [1, 1.15, 1.5, 2] as const;
export type LineSpacing = (typeof LINE_SPACINGS)[number];

const isAlignment = (value: unknown) => ALIGNMENTS.includes(value as Alignment);
const isIndent = (value: unknown) =>
  typeof value === 'number' && value > 0 && value <= INDENT.max && value % INDENT.step === 0;
const isLineSpacing = (value: unknown) => LINE_SPACINGS.includes(value as LineSpacing);

/** Null is what the style of the block says. Yjs stores nothing for it. */
const nullOr = (isKnown: (value: unknown) => boolean): AttributeSpec => ({
  default: null,
  validate: (value) => {
    if (value !== null && !isKnown(value)) throw new RangeError('Unknown paragraph format.');
  },
});

/** For every block that holds text. Changing an attribute is safe while someone else types. */
export const blockFormat = {
  align: nullOr(isAlignment),
  indent: nullOr(isIndent),
  line_spacing: nullOr(isLineSpacing),
};

/** The parts of an HTML element used here. This package also runs on the server, without a DOM. */
interface HtmlElement {
  readonly style: { readonly textAlign: string };
  getAttribute(name: string): string | null;
}

/** Alignment from any program, the rest only from nib0 itself. */
export const readBlockFormat = (element: HtmlElement): Attrs => {
  const align = element.style.textAlign;
  const indent = Number(element.getAttribute('data-indent'));
  const spacing = Number(element.getAttribute('data-line-spacing'));
  return {
    align: isAlignment(align) ? align : null,
    indent: isIndent(indent) ? indent : null,
    line_spacing: isLineSpacing(spacing) ? spacing : null,
  };
};

/** The HTML attributes. Only known values reach the style. */
export const writeBlockFormat = ({
  align,
  indent,
  line_spacing: spacing,
}: Attrs): Record<string, string | number> => {
  const style: string[] = [];
  const html: Record<string, string | number> = {};
  if (isAlignment(align)) style.push(`text-align: ${align}`);
  if (isIndent(indent)) {
    html['data-indent'] = indent;
    // The level is for narrow screens, where a step is smaller.
    style.push(`margin-left: ${indent}pt`, `--nib-indent: ${indent / INDENT.step}`);
  }
  if (isLineSpacing(spacing)) html['data-line-spacing'] = spacing;
  if (style.length) html['style'] = style.join('; ');
  return html;
};
