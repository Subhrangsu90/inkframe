/*
 * @inkframe-ui/editor/core: extensions, and the service that reads and controls
 * one editor.
 */
export { DEFAULT_EXTENSIONS } from './default-extensions';
export { EditorService } from './editor-service';
export { createExtension, type EditorExtension } from './extension';
export { history } from './extensions/history/history';
export { changeSetup, createSetup, type EditorSetup } from './setup';
