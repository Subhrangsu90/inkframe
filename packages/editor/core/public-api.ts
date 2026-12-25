/*
 * @nib0-ui/editor/core: extensions, and the service that reads and controls
 * one editor.
 */
export { DEFAULT_EXTENSIONS } from './default-extensions';
export { EditorService } from './editor-service';
export { createExtension, type EditorExtension } from './extension';
export { blockquote, toggleBlockquote } from './extensions/blockquote/blockquote';
export { divider, insertDivider } from './extensions/divider/divider';
export {
  bold,
  code,
  italic,
  strike,
  toggleBold,
  toggleCode,
  toggleItalic,
  toggleStrike,
  toggleUnderline,
  underline,
} from './extensions/formatting/formatting';
export { hardBreak, insertHardBreak } from './extensions/hard-break/hard-break';
export { heading, setHeading, setParagraph } from './extensions/heading/heading';
export { history } from './extensions/history/history';
export { indentItem, list, outdentItem, toggleList, toggleTask } from './extensions/list/list';
export { changeSetup, createSetup, type EditorSetup } from './setup';
export {
  historyButtons,
  TOOLBAR_GROUPS,
  type ToolbarButton,
  type ToolbarGroup,
  type ToolbarItem,
  type ToolbarOption,
  type ToolbarSelect,
} from './toolbar-button';
