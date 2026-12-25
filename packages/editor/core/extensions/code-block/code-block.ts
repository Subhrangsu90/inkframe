import { toCodeLanguage } from '@nib0-ui/model';
import { textblockTypeInputRule } from 'prosemirror-inputrules';
import { Plugin, type Command } from 'prosemirror-state';
import { hasOnlyCode } from '../../block-state';
import { createExtension } from '../../extension';
import { controlsKey } from '../../node-view-controls';
import { tabKey } from '../../tab-key';
import { codeBlockView } from './code-block-view';
import { codeColors } from './code-colors';
import {
  enterInCode,
  indentCode,
  leaveWithArrow,
  leaveWithBackspace,
  newLineInCode,
  outdentCode,
  startWithEnter,
  toggleCodeBlock,
} from './code-commands';

export { toggleCodeBlock } from './code-commands';

const icon =
  'M10 9l-3 3 3 3M14 15l3-3-3-3M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z';
const insertCode: Command = (state, dispatch, view) =>
  !hasOnlyCode(state) && toggleCodeBlock(state, dispatch, view);

/**
 * Several lines that a keyboard or dictation types in one go. Left to itself, Chrome
 * makes a block of each.
 */
const wholeLines = () =>
  new Plugin({
    props: {
      handleDOMEvents: {
        beforeinput(view, event) {
          const { data, inputType, cancelable } = event;
          if (inputType !== 'insertText' || !cancelable || !data?.includes('\n')) return false;
          if (!hasOnlyCode(view.state)) return false;
          event.preventDefault();
          const text = data.replace(/\r\n?/g, '\n');
          view.dispatch(view.state.tr.insertText(text).scrollIntoView());
          return true;
        },
      },
    },
  });

export const codeBlock = createExtension({
  name: 'code_block',
  // Ctrl+Enter leaves the block. ProseMirror's own keys have it.
  shortcuts: {
    Enter: (state, dispatch, view) =>
      enterInCode(state, dispatch, view) || startWithEnter(state, dispatch, view),
    'Shift-Enter': newLineInCode,
    Backspace: leaveWithBackspace,
    'Mod-Backspace': leaveWithBackspace,
    ArrowUp: leaveWithArrow(-1),
    ArrowDown: leaveWithArrow(1),
  },
  inputRules: ({ nodes }) => [
    textblockTypeInputRule(/^```([\w+#-]*)\s$/, nodes['code_block'], ([, language]) => ({
      language: toCodeLanguage(language),
    })),
  ],
  plugins: () => [
    tabKey(indentCode, outdentCode),
    controlsKey('code_block'),
    wholeLines(),
    codeColors(),
  ],
  nodeViews: { code_block: codeBlockView },
  toolbar: [
    {
      name: 'code-block',
      label: 'Code block',
      icon,
      group: 'insert',
      command: toggleCodeBlock,
      isActive: hasOnlyCode,
    },
  ],
  slashItems: [
    {
      name: 'code-block',
      label: 'Code block',
      hint: 'Lines of code, in color',
      icon,
      keywords: ['pre', 'snippet', 'programming'],
      command: insertCode,
    },
  ],
});
