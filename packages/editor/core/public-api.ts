/*
 * @nib0-ui/editor/core: extensions, and the service that reads and controls
 * one editor.
 */
export { hasOnlyCode } from './block-state';
export { DEFAULT_EXTENSIONS } from './default-extensions';
export { EditorService } from './editor-service';
export { createExtension, type EditorExtension } from './extension';
export { blockquote, toggleBlockquote } from './extensions/blockquote/blockquote';
export { callout, toggleCallout } from './extensions/callout/callout';
export { codeBlock, toggleCodeBlock } from './extensions/code-block/code-block';
export { clearFormats, clearFormatting } from './extensions/clear-formatting/clear-formatting';
export {
  highlight,
  setHighlight,
  setTextColor,
  textColor,
  toggleHighlight,
} from './extensions/colors/colors';
export {
  fontFamily,
  fontSize,
  makeTextLarger,
  makeTextSmaller,
  setFont,
  setFontSize,
} from './extensions/font/font';
export {
  editLink,
  isEditingLink,
  link,
  linkAt,
  removeLink,
  setLink,
  stopEditingLink,
  type LinkRange,
} from './extensions/link/link';
export { divider, insertDivider } from './extensions/divider/divider';
export {
  bold,
  code,
  italic,
  small,
  strike,
  subscript,
  superscript,
  toggleBold,
  toggleCode,
  toggleItalic,
  toggleSmall,
  toggleStrike,
  toggleSubscript,
  toggleSuperscript,
  toggleUnderline,
  underline,
} from './extensions/formatting/formatting';
export { hardBreak, insertHardBreak } from './extensions/hard-break/hard-break';
export { heading, setHeading, setParagraph } from './extensions/heading/heading';
export { history } from './extensions/history/history';
export {
  addImage,
  deleteImage,
  editCaption,
  insertImages,
  resizeImage,
  setImageDescription,
  setImageWidth,
  stopAddingImage,
  viewImage,
} from './extensions/image/image-commands';
export { images, type ImagesOptions } from './extensions/image/image';
export {
  imageAt,
  imagesKey,
  isAddingImage,
  selectedImage,
  type ImageBlock,
} from './extensions/image/image-state';
export {
  ImageStoreError,
  type ImageProblem,
  type ImageStore,
  type UploadOptions,
} from './extensions/image/image-store';
export { indentItem, list, outdentItem, toggleList, toggleTask } from './extensions/list/list';
export { setAlignment, textAlign } from './extensions/paragraph/alignment';
export { decreaseIndent, increaseIndent, indent } from './extensions/paragraph/indent';
export { lineSpacings, setLineSpacing } from './extensions/paragraph/line-spacing';
export { pasteCleanup } from './extensions/paste/paste';
export { placeholder } from './extensions/placeholder/placeholder';
export type { Match, SearchQuery } from './extensions/search/finder';
export { search, searchShortcuts } from './extensions/search/search';
export {
  closeSearch,
  findNext,
  findPrevious,
  openSearch,
  replaceAllMatches,
  replaceMatch,
  setSearch,
  showReplace,
} from './extensions/search/search-commands';
export { currentMatch, searchOf, type Search } from './extensions/search/search-state';
export {
  closeSlashMenu,
  insertSlashItem,
  slashMenu,
  slashQuery,
  type SlashQuery,
} from './extensions/slash-menu/slash-menu';
export {
  addTableColumn,
  addTableRow,
  deleteTable,
  deleteTableColumns,
  deleteTableRows,
  goBesideTable,
  hasHeaderRow,
  insertTable,
  resizeTableColumns,
  selectTablePart,
  setCellColor,
  table,
  toggleHeaderRow,
  type TablePart,
} from './extensions/table/table';
export { changeSetup, createSetup, type EditorSetup } from './setup';
export type { SlashItem } from './slash-item';
export { countSelected, countText, type TextCount } from './text-count';
export { asOwnUndoStep, isOwnUndoStep } from './undo-step';
export {
  historyButtons,
  TOOLBAR_GROUPS,
  type ToolbarButton,
  type ToolbarGroup,
  type ToolbarItem,
  type ToolbarNumber,
  type ToolbarOption,
  type ToolbarSelect,
} from './toolbar-button';
