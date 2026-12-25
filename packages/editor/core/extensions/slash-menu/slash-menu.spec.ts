import {
  closeSlashMenu,
  createSetup,
  DEFAULT_EXTENSIONS,
  insertSlashItem,
  slashQuery,
} from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import { DOMParser, DOMSerializer } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

describe('slash menu', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  /** Opens HTML with the cursor at the `|`. */
  function open(source: string) {
    const box = document.createElement('div');
    box.innerHTML = source;
    const doc = DOMParser.fromSchema(schema).parse(box);
    const state = EditorState.create({
      doc,
      plugins: [...createSetup(DEFAULT_EXTENSIONS).plugins],
    });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    let at = -1;
    doc.descendants((node, pos) => {
      if (node.text?.includes('|')) at = pos + node.text.indexOf('|');
    });
    const tr = view.state.tr.delete(at, at + 1);
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at)));
    return view;
  }
  const html = (view: EditorView) => {
    const box = document.createElement('div');
    const { doc } = view.state.tr.insertText('|');
    box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
    return box.innerHTML;
  };
  const type = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      if (!view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert))) {
        view.dispatch(insert());
      }
    }
    return slashQuery(view.state)?.text ?? null;
  };
  const items = DEFAULT_EXTENSIONS.flatMap(({ slashItems = [] }) => slashItems);
  /** What the document is after choosing, or false when the item doesn't fit. */
  const choose = (source: string, name: string) => {
    const view = open(source);
    type(view, '/x');
    const command = insertSlashItem(items.find((item) => item.name === name)!);
    const before = view.state.doc;
    const applies = command(view.state, undefined, view);
    expect(view.state.doc).toBe(before);
    expect(command(view.state, view.dispatch, view)).toBe(applies);
    view.state.doc.check();
    if (applies) expect(slashQuery(view.state)).toBe(null);
    return applies && html(view);
  };

  it('opens for a typed / at the start or after a space, and follows the text', () => {
    expect(type(open('<p>|</p>'), '/')).toBe('');
    expect(type(open('<p>|</p>'), '/task li')).toBe('task li');
    expect(type(open('<h1>one |two</h1>'), '/q')).toBe('q');
    expect(type(open('<p>one<br>|</p>'), '/q')).toBe('q');
  });

  it('stays closed in words, numbers, code and text that was there before', () => {
    expect(type(open('<p>and|</p>'), '/or')).toBe(null);
    expect(type(open('<p>1 |</p>'), '/ 2')).toBe(null);
    expect(type(open('<p>|</p>'), '/home/user')).toBe(null);
    expect(type(open('<p><code>a |</code></p>'), '/')).toBe(null);
    expect(type(open('<p>/|</p>'), 'q')).toBe(null);
    const pasted = open('<p>|</p>');
    pasted.dispatch(pasted.state.tr.insertText('/'));
    expect(slashQuery(pasted.state)).toBe(null);
  });

  it('closes when the cursor leaves, the / is deleted, or on request', () => {
    const view = open('<p>one |</p>');
    type(view, '/q');
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    expect(slashQuery(view.state)).toBe(null);

    const deleted = open('<p>|</p>');
    type(deleted, '/');
    deleted.dispatch(deleted.state.tr.delete(1, 2));
    expect(slashQuery(deleted.state)).toBe(null);

    const closed = open('<p>|</p>');
    type(closed, '/');
    expect(closeSlashMenu(closed.state, closed.dispatch)).toBe(true);
    expect(type(closed, 'q')).toBe(null);
    expect(html(closed)).toBe('<p>/q|</p>');
    expect(closeSlashMenu(closed.state, closed.dispatch)).toBe(false);
  });

  it.each([
    ['heading-2', '<h2>|</h2>'],
    ['bullet-list', '<ul><li><p>|</p></li></ul>'],
    ['ordered-list', '<ol><li><p>|</p></li></ol>'],
    ['task-list', '<ul data-kind="task"><li><p>|</p></li></ul>'],
    ['blockquote', '<blockquote><p>|</p></blockquote>'],
    ['divider', '<hr><p>|</p>'],
  ])('an empty paragraph becomes the block, and other text stays: %s', (name, block) => {
    expect(choose('<p>|</p>', name)).toBe(block);
    expect(choose('<p>one |</p><p>two</p>', name)).toBe(`<p>one</p>${block}<p>two</p>`);
    expect(choose('<p>one |two</p>', name)).toBe(`<p>one two</p>${block}`);
  });

  it('in a list it changes the kind of an empty item, and adds below one with text', () => {
    const list = '<ul><li><p>a</p></li><li><p>|</p></li></ul>';
    expect(choose(list, 'bullet-list')).toBe(false);
    expect(choose(list, 'ordered-list')).toBe('<ol><li><p>a</p></li><li><p>|</p></li></ol>');
    expect(choose('<ul><li><p>a |</p></li></ul>', 'bullet-list')).toBe(
      '<ul><li><p>a</p><ul><li><p>|</p></li></ul></li></ul>',
    );
  });

  it('continues the list above, and offers no quote inside a quote', () => {
    expect(choose('<ul><li><p>a</p></li></ul><p>|</p>', 'bullet-list')).toBe(
      '<ul><li><p>a</p></li><li><p>|</p></li></ul>',
    );
    expect(choose('<blockquote><p>|</p></blockquote>', 'blockquote')).toBe(false);
    expect(choose('<blockquote><p>|</p></blockquote>', 'heading-1')).toBe(
      '<blockquote><h1>|</h1></blockquote>',
    );
  });

  it('an empty document shows a hint that is not part of the text', () => {
    const view = open('<p>|</p>');
    const hint = () => [
      view.dom.getAttribute('aria-placeholder'),
      view.dom.querySelector('p')?.dataset['placeholder'] ?? null,
    ];
    expect(hint()).toEqual(['Type / for commands…', 'Type / for commands…']);
    expect(view.state.doc.textContent).toBe('');
    type(view, 'a');
    expect(hint()).toEqual([null, null]);
    view.dispatch(view.state.tr.delete(1, 2));
    expect(hint()[0]).toBe('Type / for commands…');
    view.setProps({ editable: () => false });
    expect(hint()).toEqual([null, null]);
  });
});
