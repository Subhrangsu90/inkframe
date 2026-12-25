import { createSetup, DEFAULT_EXTENSIONS, toggleBold } from '@inkframe-ui/editor/core';
import { schema } from '@inkframe-ui/model';
import { DOMParser, DOMSerializer } from 'prosemirror-model';
import { AllSelection, EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

/** The document as HTML. */
const html = (view: EditorView) => {
  const box = document.createElement('div');
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(view.state.doc.content));
  return box.innerHTML;
};
const parse = (source: string) => {
  const box = document.createElement('div');
  box.innerHTML = source;
  return DOMParser.fromSchema(schema).parse(box);
};

describe('formatting', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  function open(source = '') {
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const state = EditorState.create({ doc: parse(source), plugins: [...plugins] });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    return view;
  }
  const type = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      if (!view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert))) {
        view.dispatch(insert());
      }
    }
  };
  const typed = (text: string) => {
    const view = open();
    type(view, text);
    return html(view);
  };
  const press = (view: EditorView, key: string, shiftKey = false) => {
    const keyCode = key.toUpperCase().charCodeAt(0);
    const event = new KeyboardEvent('keydown', { key, shiftKey, keyCode, ctrlKey: true });
    return view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
  };

  it.each([
    ['b', false, 'strong'],
    ['i', false, 'em'],
    ['u', false, 'u'],
    ['S', true, 's'],
    ['M', true, 'code'],
  ])('%s formats what is typed next', (key, shift, tag) => {
    const view = open();
    expect(press(view, key, shift)).toBe(true);
    type(view, 'a');
    press(view, key, shift);
    type(view, 'b');
    expect(html(view)).toBe(`<p><${tag}>a</${tag}>b</p>`);
  });

  it('works with Caps Lock on', () => {
    const view = open();
    expect(press(view, 'B')).toBe(true);
    type(view, 'a');
    expect(html(view)).toBe('<p><strong>a</strong></p>');
  });

  it('formats all of a partly formatted selection first, and then removes it', () => {
    const view = open('<p>one <strong>two</strong> three</p>');
    view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
    toggleBold(view.state, view.dispatch, view);
    expect(html(view)).toBe('<p><strong>one two three</strong></p>');
    toggleBold(view.state, view.dispatch, view);
    expect(html(view)).toBe('<p>one two three</p>');
  });

  it.each([
    ['**a b** c', '<p><strong>a b</strong> c</p>'],
    ['x**a**', '<p>x<strong>a</strong></p>'],
    ['_a b_ c', '<p><em>a b</em> c</p>'],
    ['(_a_)', '<p>(<em>a</em>)</p>'],
    ['~~a~~ b', '<p><s>a</s> b</p>'],
    ['`a b` c', '<p><code>a b</code> c</p>'],
    ['**_a_** b', '<p><strong><em>a</em></strong> b</p>'],
  ])('%s becomes formatted text', (text, result) => {
    expect(typed(text)).toBe(result);
  });

  it.each([
    '2 ** 3 ** 4',
    '** a**',
    '**a **',
    '****',
    '***a**',
    'snake_case_name',
    'নাম_ক_খ',
    '__init__',
    '~~ a~~',
    '``a`',
    '~~~',
  ])('%s stays as it is typed', (text) => {
    expect(typed(text)).toBe(`<p>${text}</p>`);
  });

  it('leaves Markdown characters inside code alone', () => {
    const view = open('<p><code>a</code></p>');
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    type(view, ' **b**');
    expect(html(view)).toBe('<p><code>a **b**</code></p>');
  });

  it('keeps the formats the text already had', () => {
    const view = open('<p>**a <em>b</em>*</p>');
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 7)));
    type(view, '*');
    expect(html(view)).toBe('<p><strong>a <em>b</em></strong></p>');
  });

  it.each([
    [
      '<p><b>a</b><i>b</i><del>c</del><strike>d</strike></p>',
      '<strong>a</strong><em>b</em><s>cd</s>',
    ],
    // Google Docs
    [
      '<b style="font-weight:normal"><p><span style="font-weight:700">a</span>b</p></b>',
      '<strong>a</strong>b',
    ],
    ['<p><strong>a<span style="font-weight:400">b</span></strong></p>', '<strong>a</strong>b'],
    ['<p><span style="text-decoration:underline">a</span></p>', '<u>a</u>'],
    ['<p><span style="font-weight:500">a</span></p>', 'a'],
  ])('reads %s', (source, inner) => {
    expect(html(open(source))).toBe(`<p>${inner}</p>`);
  });
});
