import type { EditorExtension } from './extension';
import { blockquote } from './extensions/blockquote/blockquote';
import { divider } from './extensions/divider/divider';
import { bold, code, italic, strike, underline } from './extensions/formatting/formatting';
import { hardBreak } from './extensions/hard-break/hard-break';
import { heading } from './extensions/heading/heading';
import { history } from './extensions/history/history';
import { list } from './extensions/list/list';
import { placeholder } from './extensions/placeholder/placeholder';
import { slashMenu } from './extensions/slash-menu/slash-menu';

/** What `<nib-editor>` uses when it is given no list. */
export const DEFAULT_EXTENSIONS: readonly EditorExtension[] = [
  history,
  heading,
  bold,
  italic,
  underline,
  strike,
  code,
  blockquote,
  list,
  divider,
  hardBreak,
  slashMenu,
  placeholder('Type / for commands…'),
];
