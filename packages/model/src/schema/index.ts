import { Schema } from 'prosemirror-model';
import { bold, code, italic, strike, underline } from './marks/formatting';
import { link } from './marks/link';
import {
  fontFamily,
  fontSize,
  highlight,
  small,
  subscript,
  superscript,
  textColor,
} from './marks/styles';
import { blockquote } from './nodes/blockquote';
import { callout } from './nodes/callout';
import { codeBlock } from './nodes/code-block';
import { divider } from './nodes/divider';
import { doc } from './nodes/doc';
import { hardBreak } from './nodes/hard-break';
import { heading } from './nodes/heading';
import { caption, image } from './nodes/image';
import { list, listItem } from './nodes/list';
import { paragraph } from './nodes/paragraph';
import { table, tableCell, tableRow } from './nodes/table';
import { text } from './nodes/text';

export {
  HIGHLIGHT_COLORS,
  isDarkColor,
  nearestHighlight,
  nearestTextColor,
  TEXT_COLOR_VALUES,
  TEXT_COLORS,
  type HighlightColor,
  type TextColor,
} from './marks/colors';
export { isSafeHref, toSafeHref } from './marks/link';
export { FONT_SIZES, FONTS, isFontSize, type Font } from './marks/styles';
export {
  ALIGNMENTS,
  INDENT,
  LINE_SPACINGS,
  type Alignment,
  type LineSpacing,
} from './nodes/block-format';
export { CALLOUT_KINDS, toCalloutKind, type CalloutKind } from './nodes/callout';
export { CODE_LANGUAGES, toCodeLanguage, type CodeLanguage } from './nodes/code-block';
export { HEADING_LEVELS, type HeadingLevel } from './nodes/heading';
export { IMAGE_WIDTH, MAX_ALT_LENGTH, toImageId, toImageSource } from './nodes/image';
export { LIST_KINDS, type ListKind } from './nodes/list';
export { columnShares } from './nodes/table';

/**
 * The document schema, shared by the editor and the server. Use this one
 * instance everywhere: ProseMirror compares node types by identity. The first
 * block listed is the one ProseMirror creates by default, and the first mark is
 * the outermost element.
 */
export const schema = new Schema({
  nodes: {
    doc,
    paragraph,
    heading,
    blockquote,
    divider,
    text,
    hard_break: hardBreak,
    list,
    list_item: listItem,
    code_block: codeBlock,
    callout,
    table,
    table_row: tableRow,
    table_cell: tableCell,
    image,
    caption,
  },
  marks: {
    // Outermost, so that a link with some bold words is one link.
    link,
    font_family: fontFamily,
    // Around the highlight, which is only as high as its own text size.
    font_size: fontSize,
    highlight,
    // Inside the highlight and around the lines, which take its color.
    text_color: textColor,
    bold,
    italic,
    underline,
    strike,
    small,
    subscript,
    superscript,
    code,
  },
});
