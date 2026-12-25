import { createSetup, DEFAULT_EXTENSIONS, toggleBold } from '@nib0-ui/editor/core';
import { DOMSerializer, Node } from 'prosemirror-model';
import { AllSelection, EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

describe('typing over the whole document', () => {
  const mark = (type: string) => ({ type });
  const text = (value: string, ...marks: string[]) => ({
    type: 'text',
    text: value,
    marks: marks.map(mark),
  });
  const paragraph = (...content: object[]) => ({ type: 'paragraph', content });

  let view: EditorView;
  afterEach(() => view.destroy());

  function open(...content: object[]) {
    const { schema, plugins } = createSetup(DEFAULT_EXTENSIONS);
    const doc = Node.fromJSON(schema, { type: 'doc', content });
    view = new EditorView(document.createElement('div'), {
      state: EditorState.create({ doc, plugins: [...plugins] }),
    });
    view.dispatch(view.state.tr.setSelection(new AllSelection(doc)));
  }
  /** What ProseMirror does when a character is typed. */
  function type(value: string) {
    const { from, to } = view.state.selection;
    const handled = view.someProp('handleTextInput', (handle) =>
      handle(view, from, to, value, () => view.state.tr.insertText(value)),
    );
    if (!handled) view.dispatch(view.state.tr.insertText(value));
  }

  const html = () => {
    const box = document.createElement('div');
    box.append(
      DOMSerializer.fromSchema(view.state.schema).serializeFragment(view.state.doc.content),
    );
    return box.innerHTML;
  };

  it.each([
    ['one format', [paragraph(text('Old', 'bold'))], '<p><strong>Ne</strong></p>'],
    [
      'the format of the first text',
      [paragraph(), paragraph(text('a', 'italic'), text('b')), paragraph(text('c', 'bold'))],
      '<p><em>Ne</em></p>',
    ],
    ['no format', [paragraph(text('a'), text('b', 'bold'))], '<p>Ne</p>'],
    ['nothing', [paragraph()], '<p>Ne</p>'],
    [
      'the style of the first text',
      [{ ...paragraph(text('Old', 'italic')), type: 'heading', attrs: { level: 2 } }, paragraph()],
      '<h2><em>Ne</em></h2>',
    ],
    [
      'no format in code',
      [{ type: 'code_block' }, paragraph(text('a', 'bold'))],
      '<pre><code>Ne</code></pre>',
    ],
    [
      'no divider or quote',
      [{ type: 'divider' }, { type: 'blockquote', content: [paragraph()] }],
      '<p>Ne</p>',
    ],
  ])('keeps %s', (_, content, result) => {
    open(...content);
    type('N');
    type('e');
    expect(html()).toBe(result);
    expect(view.state.selection).toBeInstanceOf(TextSelection);
  });

  it('keeps a format that was chosen after selecting', () => {
    open(paragraph(text('Old')));
    toggleBold(view.state, view.dispatch, view);
    type('N');
    expect(view.dom.innerHTML).toBe('<p><strong>N</strong></p>');
  });
});
