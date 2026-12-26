import type { AttributeSpec, NodeSpec } from 'prosemirror-model';
import { HIGHLIGHT_COLORS, type HighlightColor } from '../marks/colors';

/** The most rows or columns one cell can cover, as in HTML. More could freeze the editor. */
const MAX_SPAN = 1000;

const isSpan = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_SPAN;
const isColor = (value: unknown): value is HighlightColor =>
  HIGHLIGHT_COLORS.includes(value as HighlightColor);
const isWidths = (value: unknown): value is readonly number[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= MAX_SPAN &&
  value.every((width) => Number.isFinite(width) && width > 0);

const checked = (value: unknown, isValid: (value: unknown) => boolean): AttributeSpec => ({
  default: value,
  validate: (next) => {
    if (next !== value && !isValid(next)) throw new RangeError('Not a value a table can have.');
  },
});

/** The parts of an HTML element used here. This package also runs on the server, without a DOM. */
interface HtmlElement {
  readonly localName: string;
  readonly style?: { readonly width?: string };
  getAttribute(name: string): string | null;
  querySelectorAll(selector: string): ArrayLike<HtmlElement>;
}

/**
 * How wide each column is, as parts of 100. A table is always as wide as the text.
 * Two people's edits together can leave a table with more or fewer columns than
 * widths, so a column without a width gets an average one.
 */
export function columnShares(widths: readonly number[] | null, columns: number): number[] {
  const known = (widths ?? []).slice(0, columns);
  const average = known.length ? known.reduce((sum, width) => sum + width, 0) / known.length : 1;
  const all = Array.from({ length: columns }, (_, column) => known[column] ?? average);
  const total = all.reduce((sum, width) => sum + width, 0);
  return all.map((width) => Math.round((width / total) * 10_000) / 100);
}

/** The widths of `<col>` elements. Null when one has none, or when they have different units. */
function readWidths(table: HtmlElement): number[] | null {
  const columns = Array.from(table.querySelectorAll(':scope > colgroup > col, :scope > col'));
  const units = new Set<string>();
  const widths = columns.flatMap((column) => {
    const text = column.style?.width || column.getAttribute('width') || '';
    const [, width, unit] = /^([\d.]+)(%|[a-z]*)$/.exec(text) ?? [];
    units.add(unit || 'px');
    const span = Number(column.getAttribute('span') ?? 1);
    return Array.from({ length: isSpan(span) ? span : 1 }, () => Number(width));
  });
  if (units.size !== 1 || !isWidths(widths)) return null;
  return columnShares(widths, widths.length);
}

/**
 * Only directly in the document: not in another table, a list or a quote. The widths
 * belong to the table and not to its cells, so changing one is one small edit.
 */
export const table: NodeSpec = {
  content: 'table_row+',
  tableRole: 'table',
  isolating: true,
  attrs: { widths: checked(null, isWidths) },
  parseDOM: [{ tag: 'table', getAttrs: (table: HtmlElement) => ({ widths: readWidths(table) }) }],
  toDOM: ({ attrs: { widths } }) => {
    if (!isWidths(widths)) return ['table', ['tbody', 0]];
    const columns = widths.map((width) => ['col', { style: `width: ${width}%` }]);
    return ['table', ['colgroup', ...columns], ['tbody', 0]];
  },
};

/**
 * Rows can have different numbers of cells: when one person adds a row and another a
 * column, the new row misses a cell (decision 0018).
 */
export const tableRow: NodeSpec = {
  content: 'table_cell+',
  tableRole: 'row',
  parseDOM: [{ tag: 'tr' }],
  toDOM: () => ['tr', 0],
};

/**
 * One kind of cell. Being a header is an attribute, because Yjs can't rename a node:
 * with another kind, a new header row would replace what someone else types in it.
 */
export const tableCell: NodeSpec = {
  content: 'block+',
  tableRole: 'cell',
  isolating: true,
  attrs: {
    colspan: checked(1, isSpan),
    rowspan: checked(1, isSpan),
    header: checked(null, (value) => value === true),
    background: checked(null, isColor),
  },
  parseDOM: [
    {
      tag: 'td, th',
      getAttrs: (cell: HtmlElement) => {
        const colspan = Number(cell.getAttribute('colspan') ?? 1);
        const rowspan = Number(cell.getAttribute('rowspan') ?? 1);
        const background = cell.getAttribute('data-background');
        return {
          colspan: isSpan(colspan) ? colspan : 1,
          rowspan: isSpan(rowspan) ? rowspan : 1,
          header: cell.localName === 'th' || null,
          // Only nib0's own. Pasting finds the closest one for other colors first.
          background: isColor(background) ? background : null,
        };
      },
    },
  ],
  toDOM: ({ attrs: { colspan, rowspan, header, background } }) => [
    header ? 'th' : 'td',
    {
      ...(isSpan(colspan) && colspan > 1 && { colspan }),
      ...(isSpan(rowspan) && rowspan > 1 && { rowspan }),
      ...(isColor(background) && { 'data-background': background }),
    },
    0,
  ],
};
