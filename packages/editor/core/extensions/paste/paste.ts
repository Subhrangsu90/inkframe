import { Slice, type Node } from 'prosemirror-model';
import { Plugin, type EditorState } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { cleanHtml } from './clean-html';

/** The language VS Code adds to what it copies. Only browsers built on Chromium pass it on. */
function readCodeMode(data: DataTransfer | null): string | null {
  try {
    const { mode } = JSON.parse(data?.getData('vscode-editor-data') || '{}') as { mode?: unknown };
    return typeof mode === 'string' ? mode : null;
  } catch {
    return null;
  }
}

const hasCodeLines = (block: Node | null) =>
  !!block?.type.spec.code && block.textContent.includes('\n');

/**
 * Blocks that stay whole. ProseMirror puts the text of the first and the last one into
 * the lines at the cursor. In an empty line the first one would lose its alignment and
 * indent, and lines of code would become one line of text.
 */
function keepWhole({ content, openStart, openEnd }: Slice, { selection }: EditorState): Slice {
  const { $from, empty } = selection;
  const { firstChild: first, lastChild: last } = content;
  const isEmptyLine = empty && $from.parent.isTextblock && !$from.parent.content.size;
  const isFirstWhole = hasCodeLines(first) || (isEmptyLine && content.childCount > 1);
  return new Slice(
    content,
    first?.isTextblock && isFirstWhole ? 0 : openStart,
    hasCodeLines(last) ? 0 : openEnd,
  );
}

/** Text from Word, Excel, Google Docs, VS Code and web pages keeps its structure and what the writer chose, not the looks of the program. */
export const pasteCleanup = createExtension({
  name: 'paste_cleanup',
  plugins: () => {
    let codeMode: string | null = null;
    let plainText = '';
    const read = (data: DataTransfer | null) => {
      codeMode = readCodeMode(data);
      plainText = data?.getData('text/plain') ?? '';
      return false;
    };
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            // Before ProseMirror reads the HTML, which doesn't get the event.
            paste: (_view, event) => read(event.clipboardData),
            drop: (_view, event) => read(event.dataTransfer),
          },
          transformPasted: (slice, view, isPlain) =>
            isPlain ? slice : keepWhole(slice, view.state),
          transformPastedHTML: (html) => cleanHtml(html, codeMode, plainText),
        },
      }),
    ];
  },
});
