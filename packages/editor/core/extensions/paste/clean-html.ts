import { INDENT, isDarkColor, nearestHighlight, nearestTextColor } from '@nib0-ui/model';
import { COPY_FROM } from '../image/pasted-images';
import { readCodeLines, readLineBreaks } from './code';
import { readImages } from './images';
import { moveListsIntoItems, readWordLists, readWordOnlineLists } from './lists';
import {
  DOCS_DEFAULTS,
  readTextLooks,
  readWordDefaults,
  toPoints,
  wrapContent,
} from './text-looks';

const BLOCKS =
  'p, h1, h2, h3, h4, h5, h6, ul, ol, li, table, blockquote, pre, hr, div, figure, dl, section, article';
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
/** Never text of the document, though some of it has text. */
const NOT_CONTENT = 'script, style, title, meta, link, template, noscript, xml';

const styled = (root: ParentNode, selector = '[style]') => [
  ...root.querySelectorAll<HTMLElement>(selector),
];
const rawStyle = (element: Element) => element.getAttribute('style') ?? '';

/**
 * Rewrites what another program copied as the plain HTML that the document format
 * reads. The page it makes it in is never shown: nothing in it runs or loads. What
 * reaches the document is still only what the format allows.
 */
export function cleanHtml(html: string, codeMode: string | null = null, plainText = ''): string {
  // Copied from nib0, or another editor that writes its own format.
  if (html.includes('data-pm-slice')) return html;
  // A page can't start with a part of a table: the browser would leave out the cells.
  const isPart = /^\s*(?:<meta[^>]*>|<!--.*?-->|\s)*<(?:t[rdh]|thead|tbody|tfoot|col)\b/i.test(
    html,
  );
  const { body } = new DOMParser().parseFromString(
    isPart ? `<table>${html}</table>` : html,
    'text/html',
  );

  const isSheet = /office:excel|data-sheets-|google-sheets/i.test(html);
  const isWord = !isSheet && /\bmso-|class="?Mso|office:word/i.test(html);
  const isDocs = html.includes('docs-internal-guid-');

  // Only this file says what is copied from where.
  for (const image of body.querySelectorAll(`[${COPY_FROM}]`)) image.removeAttribute(COPY_FROM);
  if (isSheet) {
    applyClasses(body, html);
    readSheetCells(body, plainText);
  }
  removeHidden(body);
  readCodeLines(body, codeMode);
  readLineBreaks(body);
  if (isWord) {
    // Bookmarks, also between the items of a list.
    body.querySelectorAll('span:empty').forEach((mark) => mark.remove());
    readWordLists(body);
    readWordStyles(body);
  }
  if (isDocs) readDocsLineBreaks(body);
  readWordOnlineLists(body);
  moveListsIntoItems(body);
  if (isWord || isDocs) {
    readBlockFormat(body);
    readHighlights(body);
    readTextLooks(styled(body, 'span[style]'), isDocs ? DOCS_DEFAULTS : readWordDefaults(html));
    readImages(body, isDocs);
  }
  dropDefaults(body, isWord || isDocs || isSheet);
  readTables(body, isSheet);
  return body.innerHTML;
}

const TOO_NARROW = /^#+$/;

/**
 * Excel writes a space in an empty cell with a border, and ### for a number or a date in
 * a column that is too narrow. The plain text it copies too has the real value.
 */
function readSheetCells(body: HTMLElement, plainText: string): void {
  const lines = plainText.split(/\r?\n/).map((line) => line.split('\t'));
  const cells = [...body.querySelectorAll('tr')].flatMap((row, r) => {
    let column = 0;
    return [...row.cells].map((cell) => {
      const value = lines[r]?.[column]?.trim() ?? '';
      column += cell.colSpan;
      return { cell, text: cell.textContent.trim(), value };
    });
  });
  // Never a value from another cell: all the others have to be the same in both.
  const isSame = cells.every(({ text, value }) => TOO_NARROW.test(text) || text === value);
  for (const { cell, text, value } of cells) {
    if (!text) cell.textContent = '';
    else if (isSame && value && TOO_NARROW.test(text)) cell.textContent = value;
  }
}

/** Excel writes the format of its cells as classes, and one style for each. */
function applyClasses(body: HTMLElement, html: string): void {
  for (const [, name, style] of html.matchAll(/\.((?:xl|font)\d+)\s*\{([^}]*)\}/g)) {
    for (const element of styled(body, `.${name}`)) {
      element.style.cssText = `${style};${rawStyle(element)}`;
    }
  }
}

function removeHidden(body: HTMLElement): void {
  const doc = body.ownerDocument;
  body.querySelectorAll(NOT_CONTENT).forEach((element) => element.remove());
  const comments = doc.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const found: Node[] = [];
  while (comments.nextNode()) found.push(comments.currentNode);
  found.forEach((comment) => (comment as Comment).remove());

  for (const element of styled(body)) {
    const isHidden =
      element.style.display === 'none' ||
      /mso-hide:\s*all|mso-element:\s*comment-list|mso-comment-reference/i.test(rawStyle(element));
    if (isHidden) element.remove();
  }
  // The end of a paragraph in Word on the web.
  body.querySelectorAll('.TextRun ~ .EOP').forEach((end) => end.remove());
  // A checklist of Google Docs has a picture of each checkbox.
  body.querySelectorAll('li[role=checkbox] > img').forEach((image) => image.remove());
  body.querySelectorAll('br.Apple-interchange-newline').forEach((end) => end.remove());
  body.querySelectorAll('.Apple-converted-space').forEach((space) => space.replaceWith(' '));
}

function rename(element: Element, name: string): HTMLElement {
  const next = element.ownerDocument.createElement(name);
  for (const { name: attribute, value } of element.attributes) next.setAttribute(attribute, value);
  next.append(...element.childNodes);
  element.replaceWith(next);
  return next;
}

function readWordStyles(body: HTMLElement): void {
  for (const paragraph of body.querySelectorAll('p')) {
    // An empty line has a space, so that Word gives it a height.
    if (!paragraph.textContent!.trim() && !paragraph.querySelector('img, br')) {
      paragraph.replaceChildren();
    }
    if (paragraph.classList.contains('MsoTitle')) rename(paragraph, 'h1');
    if (/^Mso(Intense)?Quote/.test(paragraph.className)) {
      const before = paragraph.previousElementSibling;
      const quote =
        before?.localName === 'blockquote'
          ? before
          : body.ownerDocument.createElement('blockquote');
      paragraph.before(quote);
      quote.append(paragraph);
    }
  }
  for (const tab of styled(body, 'span[style*="mso-tab-count"]')) tab.replaceWith(' ');
}

/** Google Docs writes an empty paragraph as a line break between two others. */
function readDocsLineBreaks(body: HTMLElement): void {
  const isBlock = (element: Element | null) => !element || element.matches(`${BLOCKS}, br`);
  for (const lineBreak of body.querySelectorAll('br')) {
    const { previousElementSibling: before, nextElementSibling: after, parentElement } = lineBreak;
    const isBetween =
      isBlock(before) &&
      isBlock(after) &&
      parentElement!.matches('body, b, div') &&
      (before || after);
    if (!isBetween) continue;
    if (before && after) lineBreak.replaceWith(body.ownerDocument.createElement('p'));
    else lineBreak.remove();
  }
}

/** One of the four that nib0 has. Null for what is normal in that program, or in nib0. */
function toLineSpacing(height: string): number | null {
  // Google Docs counts from the size of the letters, Word from the height of a line.
  const times =
    height === 'normal'
      ? 1
      : height.endsWith('%')
        ? parseFloat(height) / 100
        : Number(height) / 1.2;
  if (!(times > 0)) return null;
  if (times < 1.04) return 1;
  if (times < 1.3) return null;
  return times < 1.75 ? 1.5 : 2;
}

/** Indent and line spacing, as nib0 itself writes them. */
function readBlockFormat(body: HTMLElement): void {
  for (const block of styled(body, `:is(p, ${HEADINGS})[style]`)) {
    const { marginLeft, lineHeight } = block.style;
    const indent = Math.min(
      INDENT.max,
      Math.round(toPoints(marginLeft) / INDENT.step) * INDENT.step,
    );
    if (indent && !block.closest('li')) block.dataset['indent'] = String(indent);
    // Word's table styles set it on every paragraph.
    const spacing = block.closest('td, th') ? null : toLineSpacing(lineHeight);
    if (spacing) block.dataset['lineSpacing'] = String(spacing);
  }
}

function readHighlights(body: HTMLElement): void {
  for (const text of styled(body, 'span[style]')) {
    const color = nearestHighlight(text.style.backgroundColor);
    if (color) wrapContent(text, 'mark').dataset['color'] = color;
  }
}

/** What a program or a page does to all text of a kind is not a choice of the writer. */
function dropDefaults(body: HTMLElement, isOffice: boolean): void {
  for (const element of styled(body)) {
    const { style } = element;
    const isDark = isDarkColor(style.backgroundColor);
    if (isDark) for (const inside of [element, ...styled(element)]) inside.style.color = '';
    // The page made its headings heavy, and nib0 does that itself.
    if (element.matches(`${HEADINGS}, th`)) style.fontWeight = '';
    if (element.closest('a[href]')) {
      style.color = '';
      style.textDecoration = '';
    }
    // The gray text of a web page, and the lower headings of Google Docs.
    const isGray = nearestTextColor(style.color)?.startsWith('gray');
    if (isGray && (!isOffice || element.closest(HEADINGS))) style.color = '';
    if (/underline.*line-through|line-through.*underline/.test(style.textDecoration)) {
      style.textDecoration = '';
      wrapContent(wrapContent(element, 'u'), 's');
    }
  }
}

const ALIGN = /^(center|right|justify)$/;

function readTables(body: HTMLElement, isSheet: boolean): void {
  const doc = body.ownerDocument;
  for (const cell of styled(body, 'td, th')) {
    const color = nearestHighlight(
      cell.style.backgroundColor || cell.getAttribute('bgcolor') || '',
    );
    if (color) cell.dataset['background'] = color;
    // In nib0 the text of a cell is aligned, not the cell.
    const align = cell.style.textAlign || cell.getAttribute('align') || '';
    if (ALIGN.test(align) && cell.childNodes.length && !cell.querySelector(BLOCKS)) {
      wrapContent(cell, 'p').style.textAlign = align;
    }
  }
  for (const table of body.querySelectorAll('table')) {
    const cells = [...(table.rows[0]?.cells ?? [])];
    if (isSheet && table.rows.length === 1 && cells.length === 1) {
      const text = doc.createElement('div');
      text.setAttribute('style', rawStyle(cells[0]!));
      text.append(...cells[0]!.childNodes);
      table.replaceWith(text);
      continue;
    }
    if (table.tHead?.rows[0] === table.rows[0]) {
      for (const cell of cells) if (cell.localName === 'td') rename(cell, 'th');
    }
    // Word writes the widths only on the cells.
    const widths = cells.map((cell) => cell.style.width || cell.getAttribute('width') || '');
    if (
      table.querySelector('col') ||
      !widths.every((width, i) => width && cells[i]!.colSpan === 1)
    ) {
      continue;
    }
    const columns = doc.createElement('colgroup');
    for (const width of widths)
      columns.appendChild(doc.createElement('col')).style.width = /\d$/.test(width)
        ? `${width}px`
        : width;
    table.prepend(columns);
  }
}
