import type { EditorExtension } from './extension';
import { blockquote } from './extensions/blockquote/blockquote';
import { divider } from './extensions/divider/divider';
import { callout } from './extensions/callout/callout';
import { codeBlock } from './extensions/code-block/code-block';
import { clearFormats } from './extensions/clear-formatting/clear-formatting';
import { highlight, textColor } from './extensions/colors/colors';
import { fontFamily, fontSize } from './extensions/font/font';
import {
  bold,
  code,
  italic,
  small,
  strike,
  subscript,
  superscript,
  underline,
} from './extensions/formatting/formatting';
import { hardBreak } from './extensions/hard-break/hard-break';
import { heading } from './extensions/heading/heading';
import { history } from './extensions/history/history';
import { link } from './extensions/link/link';
import { list } from './extensions/list/list';
import { textAlign } from './extensions/paragraph/alignment';
import { indent } from './extensions/paragraph/indent';
import { lineSpacings } from './extensions/paragraph/line-spacing';
import { pasteCleanup } from './extensions/paste/paste';
import { placeholder } from './extensions/placeholder/placeholder';
import { search } from './extensions/search/search';
import { slashMenu } from './extensions/slash-menu/slash-menu';
import { table } from './extensions/table/table';

/** What `<nib-editor>` uses when it is given no list. */
export const DEFAULT_EXTENSIONS: readonly EditorExtension[] = [
  history,
  // Before the blocks, so that Backspace takes the indent away first.
  textAlign,
  lineSpacings,
  indent,
  heading,
  fontFamily,
  fontSize,
  bold,
  italic,
  underline,
  strike,
  code,
  textColor,
  highlight,
  small,
  subscript,
  superscript,
  clearFormats,
  link,
  blockquote,
  list,
  divider,
  codeBlock,
  callout,
  // After the blocks a cell can hold, so that a list in it gets Tab first.
  table,
  hardBreak,
  slashMenu,
  search,
  pasteCleanup,
  placeholder('Type / for commands…'),
];
