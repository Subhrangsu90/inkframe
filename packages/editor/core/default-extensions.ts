import type { EditorExtension } from './extension';
import { bold, code, italic, strike, underline } from './extensions/formatting/formatting';
import { history } from './extensions/history/history';

/** What `<ink-editor>` uses when it is given no list. */
export const DEFAULT_EXTENSIONS: readonly EditorExtension[] = [
  history,
  bold,
  italic,
  underline,
  strike,
  code,
];
