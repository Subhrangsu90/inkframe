import {
  createSetup,
  indentItem,
  DEFAULT_EXTENSIONS,
  insertDivider,
  insertHardBreak,
  outdentItem,
  setHeading,
  setParagraph,
  toggleBlockquote,
  toggleList,
  toggleTask,
  type ToolbarSelect,
} from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import { DOMParser, DOMSerializer } from 'prosemirror-model';
import {
  AllSelection,
  EditorState,
  NodeSelection,
  TextSelection,
  type Command,
} from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

describe('blocks', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  /** Opens HTML. A `|` is the cursor, and two are the ends of the selection. */
  function open(source: string) {
    const box = document.createElement('div');
    box.innerHTML = source;
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const doc = DOMParser.fromSchema(schema).parse(box);
    const state = EditorState.create({ doc, plugins: [...plugins] });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    const ends: number[] = [];
    for (let found = true; found;) {
      found = false;
      view.state.doc.descendants((node, pos) => {
        const index = node.text?.indexOf('|') ?? -1;
        if (found || index < 0) return;
        found = true;
        ends.push(pos + index);
        view.dispatch(view.state.tr.delete(pos + index, pos + index + 1));
      });
    }
    if (ends.length) {
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, ends[0], ends.at(-1))),
      );
    }
    return view;
  }
  /** The document as HTML, with the cursor when nothing is selected. */
  const html = (view: EditorView) => {
    const { selection, tr } = view.state;
    const { doc } = selection instanceof TextSelection && selection.empty ? tr.insertText('|') : tr;
    const box = document.createElement('div');
    box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
    return box.innerHTML;
  };
  const run = (source: string, command: Command) => {
    const view = open(source);
    const before = view.state.doc;
    const applies = command(view.state, undefined, view);
    expect(view.state.doc).toBe(before);
    expect(command(view.state, view.dispatch, view)).toBe(applies);
    view.state.doc.check();
    return applies ? html(view) : false;
  };
  const type = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      if (!view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert))) {
        view.dispatch(insert());
      }
    }
    return html(view);
  };
  const press = (view: EditorView, key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, ...more });
    view.someProp('handleKeyDown', (handle) => handle(view, event));
    return html(view);
  };

  describe('headings', () => {
    it.each([1, 2, 3, 4, 5, 6])('level %i has a shortcut and a Markdown form', (level) => {
      const keys = { ctrlKey: true, altKey: true };
      expect(press(open('<p>a|b</p>'), `${level}`, keys)).toBe(`<h${level}>a|b</h${level}>`);
      expect(press(open(`<h${level}>a|b</h${level}>`), '0', keys)).toBe('<p>a|b</p>');
      expect(type(open('<p>|b</p>'), `${'#'.repeat(level)} a`)).toBe(`<h${level}>a|b</h${level}>`);
    });

    it('changes every selected block, and keeps the formats of its text', () => {
      const source = '<p>o|ne <strong>two</strong></p><h3>three</h3><p>fo|ur</p><p>five</p>';
      expect(run(source, setHeading(2))).toBe(
        '<h2>one <strong>two</strong></h2><h2>three</h2><h2>four</h2><p>five</p>',
      );
      expect(run('<h2>a|</h2>', setHeading(2))).toBe(false);
      expect(run('<p>a|</p>', setParagraph)).toBe(false);
    });

    it('seven signs, or signs after text, stay as they are', () => {
      expect(type(open('<p>|</p>'), '####### a')).toBe('<p>####### a|</p>');
      expect(type(open('<p>a|</p>'), ' # b')).toBe('<p>a # b|</p>');
    });

    it('Backspace right after takes the change back', () => {
      const view = open('<p>|</p>');
      expect(type(view, '# ')).toBe('<h1>|</h1>');
      expect(press(view, 'Backspace')).toBe('<p># |</p>');
    });

    it('Enter at the end continues with normal text', () => {
      expect(press(open('<h2>one|</h2>'), 'Enter')).toBe('<h2>one</h2><p>|</p>');
      expect(press(open('<h2>o|ne</h2>'), 'Enter')).toBe('<h2>o</h2><h2>|ne</h2>');
    });

    it('Backspace leaves a heading that has nothing to join', () => {
      expect(press(open('<p>a</p><h2>|</h2>'), 'Backspace')).toBe('<p>a</p><p>|</p>');
      expect(press(open('<h2>|one</h2>'), 'Backspace')).toBe('<p>|one</p>');
      expect(press(open('<p>a</p><h2>|one</h2>'), 'Backspace')).toBe('<p>a|one</p>');
    });

    it('the style list shows the style that all selected blocks have', () => {
      const [{ options }] = DEFAULT_EXTENSIONS.flatMap(({ toolbar = [] }) => toolbar).filter(
        (item): item is ToolbarSelect => item.name === 'style',
      );
      const shown = (source: string) => {
        const { state } = open(source);
        return options.filter(({ isActive }) => isActive(state)).map(({ label }) => label);
      };
      expect(options.map(({ label }) => label)).toEqual([
        'Normal',
        ...[1, 2, 3, 4, 5, 6].map((level) => `Heading ${level}`),
      ]);
      expect(shown('<p>|a</p>')).toEqual(['Normal']);
      expect(shown('<h4>a|b</h4><blockquote><h4>c|</h4></blockquote>')).toEqual(['Heading 4']);
      expect(shown('<h4>a|b</h4><h5>c|</h5>')).toEqual([]);
    });
  });

  describe('quotes', () => {
    it('go around the selected blocks, and away again', () => {
      const quoted = '<p>a</p><blockquote><h2>b</h2><p>c</p></blockquote><p>d</p>';
      expect(run('<p>a</p><h2>|b</h2><p>c|</p><p>d</p>', toggleBlockquote)).toBe(quoted);
      expect(run('<blockquote><p>a</p><p>b|</p></blockquote>', toggleBlockquote)).toBe(
        '<blockquote><p>a</p></blockquote><p>b|</p>',
      );
    });

    it('a quote in the selection joins the new one', () => {
      expect(
        run(
          '<p>a|</p><blockquote><p>b</p><p>c</p></blockquote><p>d</p><blockquote><p>e|</p></blockquote>',
          toggleBlockquote,
        ),
      ).toBe('<blockquote><p>a</p><p>b</p><p>c</p><p>d</p><p>e</p></blockquote>');
    });

    it('work on the whole document after Ctrl+A', () => {
      const view = open('<p>a</p><hr><p>b</p>');
      const all = () => view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
      all();
      toggleBlockquote(view.state, view.dispatch);
      expect(html(view)).toBe('<blockquote><p>a</p><hr><p>b</p></blockquote>');
    });

    it('have a Markdown form, and join the quote above', () => {
      expect(type(open('<p>|a</p>'), '> ')).toBe('<blockquote><p>|a</p></blockquote>');
      expect(type(open('<blockquote><p>a</p></blockquote><p>|</p>'), '> b')).toBe(
        '<blockquote><p>a</p><p>b|</p></blockquote>',
      );
    });

    it('Enter on an empty line, and Backspace at the start, leave the quote', () => {
      expect(press(open('<blockquote><p>a</p><p>|</p></blockquote>'), 'Enter')).toBe(
        '<blockquote><p>a</p></blockquote><p>|</p>',
      );
      expect(press(open('<p>a</p><blockquote><p>|b</p></blockquote>'), 'Backspace')).toBe(
        '<p>a</p><p>|b</p>',
      );
    });
  });

  describe('lists', () => {
    const li = (text: string, checked = false) =>
      `<li${checked ? ' data-checked="true"' : ''}><p>${text}</p></li>`;
    const ul = (...items: string[]) => `<ul>${items.join('')}</ul>`;
    const ol = (...items: string[]) => `<ol>${items.join('')}</ol>`;
    const tasks = (...items: string[]) => `<ul data-kind="task">${items.join('')}</ul>`;
    const nested = (text: string, inner: string) => `<li><p>${text}</p>${inner}</li>`;
    const all = (view: EditorView) =>
      view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));

    it('each selected block becomes an item, and goes back', () => {
      const plain = '<p>|a</p><h2>b</h2><p>c|</p><p>d</p>';
      const made = '<ul><li><p>a</p></li><li><h2>b</h2></li><li><p>c</p></li></ul><p>d</p>';
      const view = open(plain);
      expect(toggleList('bullet')(view.state, view.dispatch)).toBe(true);
      expect(html(view)).toBe(made);
      toggleList('bullet')(view.state, view.dispatch);
      expect(html(view)).toBe(plain.replaceAll('|', ''));
    });

    it('another kind keeps the items, their text and what is checked', () => {
      expect(run(ul(li('<em>a</em>'), li('b|')), toggleList('ordered'))).toBe(
        ol(li('<em>a</em>'), li('b|')),
      );
      expect(run(tasks(li('a', true), li('b|')), toggleList('bullet'))).toBe(
        ul(li('a', true), li('b|')),
      );
      expect(run(ul(li('x'), nested('a', ol(li('b|')))), toggleList('task'))).toBe(
        ul(li('x'), nested('a', tasks(li('b|')))),
      );
    });

    it('one item leaves the list, also from an inner one', () => {
      expect(run(ul(li('a'), li('b|'), li('c')), toggleList('bullet'))).toBe(
        `${ul(li('a'))}<p>b|</p>${ul(li('c'))}`,
      );
      expect(run(ul(nested('a', ul(li('b|')))), toggleList('bullet'))).toBe(
        `${ul(li('a'))}<p>b|</p>`,
      );
    });

    it('lists that touch the new one join it, but other kinds do not', () => {
      expect(run(`${ul(li('a'))}<p>b|</p>${ul(li('c'))}`, toggleList('bullet'))).toBe(
        ul(li('a'), li('b|'), li('c')),
      );
      expect(run(`${ol(li('a'))}<p>b|</p>`, toggleList('bullet'))).toBe(ol(li('a')) + ul(li('b|')));
      expect(run(`<p>|a</p>${ol(li('b'))}<p>c|</p>`, toggleList('task'))).toBe(
        tasks(li('a'), li('b'), li('c')),
      );
    });

    it('work on the whole document, and leave dividers between them', () => {
      const view = open('<p>a</p><hr><p>b</p><p>c</p>');
      all(view);
      toggleList('ordered')(view.state, view.dispatch);
      expect(html(view)).toBe(`${ol(li('a'))}<hr>${ol(li('b'), li('c'))}`);
      all(view);
      toggleList('ordered')(view.state, view.dispatch);
      expect(html(view)).toBe('<p>a</p><hr><p>b</p><p>c</p>');
      const divider = open('<hr>');
      all(divider);
      expect(toggleList('bullet')(divider.state, undefined)).toBe(false);
    });

    it.each([
      ['- ', ul(li('a|'))],
      ['* ', ul(li('a|'))],
      ['1. ', ol(li('a|'))],
      ['1) ', ol(li('a|'))],
      ['7. ', `<ol start="7">${li('a|')}</ol>`],
      ['[ ] ', tasks(li('a|'))],
      ['[] ', tasks(li('a|'))],
      ['[x] ', tasks(li('a|', true))],
      ['- [ ] ', tasks(li('a|'))],
      ['- [x] ', tasks(li('a|', true))],
      ['- - ', ul(li('- a|'))],
    ])('typing "%s" starts one', (signs, result) => {
      expect(type(open('<p>|</p>'), `${signs}a`)).toBe(result);
    });

    it('typing continues the list above when the kind and the number fit', () => {
      expect(type(open(`${ol(li('a'), li('b'))}<p>|</p>`), '3. ')).toBe(
        ol(li('a'), li('b'), li('|')),
      );
      expect(type(open(`${ol(li('a'))}<p>|</p>`), '1. ')).toBe(ol(li('a')) + ol(li('|')));
      expect(type(open(`${ul(li('a'))}<p>|</p>`), '1. ')).toBe(ul(li('a')) + ol(li('|')));
    });

    it('signs in a heading, after text or in a longer list stay text', () => {
      expect(type(open('<h1>|</h1>'), '1. a')).toBe('<h1>1. a|</h1>');
      expect(type(open('<p>a|</p>'), ' - b')).toBe('<p>a - b|</p>');
      expect(type(open(ul(li('a'), li('|'))), '[ ] b')).toBe(ul(li('a'), li('[ ] b|')));
    });

    it('Backspace right after typing takes the list back', () => {
      const view = open('<p>|</p>');
      type(view, '1. ');
      expect(press(view, 'Backspace')).toBe('<p>1. |</p>');
    });

    it('Enter makes a new item, and leaves the list from an empty one', () => {
      expect(press(open(ul(li('a|b'))), 'Enter')).toBe(ul(li('a'), li('|b')));
      expect(press(open(ul(li('a'), li('|'))), 'Enter')).toBe(`${ul(li('a'))}<p>|</p>`);
      expect(press(open(ul(li('a'), li('|'), li('b'))), 'Enter')).toBe(
        `${ul(li('a'))}<p>|</p>${ul(li('b'))}`,
      );
      expect(press(open(ul(nested('a', ul(li('b'), li('|'))))), 'Enter')).toBe(
        ul(nested('a', ul(li('b'))), li('|')),
      );
      expect(press(open('<ul><li><h2>a|</h2></li></ul>'), 'Enter')).toBe(
        '<ul><li><h2>a</h2></li><li><p>|</p></li></ul>',
      );
      expect(press(open('<ul><li><p>a</p><p>|</p></li></ul>'), 'Enter')).toBe(ul(li('a'), li('|')));
      expect(press(open(ul(li('a|b'), li('c'), li('d|e'))), 'Enter')).toBe(ul(li('a'), li('|e')));
    });

    it('a new task is not done, and Enter at the start keeps the check with its text', () => {
      expect(press(open(tasks(li('a|', true))), 'Enter')).toBe(tasks(li('a', true), li('|')));
      expect(press(open(tasks(li('a|b', true))), 'Enter')).toBe(tasks(li('a', true), li('|b')));
      expect(press(open(tasks(li('|a', true))), 'Enter')).toBe(tasks(li(''), li('|a', true)));
    });

    it('Tab and Shift+Tab nest items, and the inner list has the same kind', () => {
      const flat = tasks(li('a'), li('b|', true));
      const deep = tasks(nested('a', tasks(li('b|', true))));
      expect(run(flat, indentItem)).toBe(deep);
      const view = open(flat);
      expect(press(view, 'Tab')).toBe(deep);
      expect(press(view, 'Tab')).toBe(deep);
      expect(press(view, 'Tab', { shiftKey: true })).toBe(flat);
      expect(press(view, ']', { ctrlKey: true })).toBe(deep);
      expect(press(view, '[', { ctrlKey: true })).toBe(flat);
      expect(run(ol(nested('a', ul(li('b'))), li('c|')), indentItem)).toBe(
        ol(nested('a', ul(li('b'), li('c|')))),
      );
      expect(run(ul(li('a|')), outdentItem)).toBe('<p>a|</p>');
      expect(run('<p>a|</p>', indentItem)).toBe(false);
      expect(run('<p>a|</p>', outdentItem)).toBe(false);
    });

    it('Tab leaves the editor outside lists, and after Esc', () => {
      const handled = (view: EditorView, key: string, more: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true, ...more });
        return view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
      };
      expect(handled(open('<p>a|</p>'), 'Tab')).toBe(false);
      const view = open(ul(li('a'), li('b|')));
      expect(handled(view, 'Tab')).toBe(true);
      handled(view, 'Escape');
      handled(view, 'Shift', { shiftKey: true });
      expect(handled(view, 'Tab', { shiftKey: true })).toBe(false);
      expect(handled(view, 'Tab', { shiftKey: true })).toBe(true);
    });

    it('Backspace takes an item out, and then joins its text to the item above', () => {
      const view = open(ol(li('a'), li('|b'), li('c')));
      expect(press(view, 'Backspace')).toBe(`${ol(li('a'))}<p>|b</p>${ol(li('c'))}`);
      expect(press(view, 'Backspace')).toBe(ol(li('a|b'), li('c')));
      const empty = open(`${ul(nested('a', ul(li('b'))))}<p>|</p>`);
      expect(press(empty, 'Backspace')).toBe(ul(nested('a', ul(li('b|')))));
    });

    it('Delete at the end of an item joins the text of the next', () => {
      expect(press(open(ul(li('a|'), li('b'), li('c'))), 'Delete')).toBe(ul(li('a|b'), li('c')));
      expect(press(open(`${ul(li('a|'))}<p>b</p>`), 'Delete')).toBe(ul(li('a|b')));
    });

    it('Ctrl+Enter checks the selected tasks, and unchecks them when all are', () => {
      const view = open(tasks(li('a|', true), li('b|'), li('c')));
      press(view, 'Enter', { ctrlKey: true });
      expect(html(view)).toBe(tasks(li('a', true), li('b', true), li('c')));
      press(view, 'Enter', { ctrlKey: true });
      expect(html(view)).toBe(tasks(li('a'), li('b'), li('c')));
      expect(run(ul(li('a|')), toggleTask)).toBe(false);
    });

    it('a checkbox changes its own item, but not in a document that is only read', () => {
      const view = open(tasks(li('a|'), li('Buy milk')));
      // Browsers send a change only for a checkbox on the page.
      document.body.append(view.dom);
      const box = () => view.dom.querySelectorAll('input')[1];
      expect([box().ariaLabel, box().checked, box().tabIndex]).toEqual(['Buy milk', false, -1]);
      box().click();
      expect(html(view)).toBe(tasks(li('a|'), li('Buy milk', true)));
      expect(box().checked).toBe(true);
      view.setProps({ editable: () => false });
      box().click();
      expect(box().checked).toBe(true);
      expect(view.state.doc.child(0).child(1).attrs['checked']).toBe(true);
    });

    it('a quote goes around a whole list, and away without changing it', () => {
      const list = ul(li('a|'), li('b|'));
      const view = open(list);
      toggleBlockquote(view.state, view.dispatch);
      expect(html(view)).toBe(`<blockquote>${ul(li('a'), li('b'))}</blockquote>`);
      toggleBlockquote(view.state, view.dispatch);
      expect(html(view)).toBe(ul(li('a'), li('b')));
      expect(run(`<blockquote>${ul(li('a|'))}</blockquote>`, toggleBlockquote)).toBe(ul(li('a|')));
    });

    it('checklists from Google Docs and GitHub become task lists', () => {
      const google =
        '<ul><li role="checkbox" aria-checked="true"><p>a</p></li><li role="checkbox" aria-checked="false"><p>b</p></li></ul>';
      const github =
        '<ul><li><input type="checkbox" checked> a</li><li><input type="checkbox"> b</li></ul>';
      for (const source of [google, github]) {
        all(open(source));
        const view = open(source);
        all(view);
        expect(html(view)).toBe(tasks(li('a', true), li('b')));
      }
      const outer = `<ul><li>a${github}</li></ul>`;
      const view = open(outer);
      all(view);
      expect(html(view)).toBe(ul(nested('a', tasks(li('a', true), li('b')))));
    });
  });

  describe('dividers', () => {
    it.each([
      ['<p>|</p>', '<hr><p>|</p>'],
      ['<p>|ab</p>', '<hr><p>|ab</p>'],
      ['<p>a|b</p>', '<p>a</p><hr><p>|b</p>'],
      ['<h2>a|b</h2>', '<h2>a</h2><hr><h2>|b</h2>'],
      ['<h2>ab|</h2>', '<h2>ab</h2><hr><p>|</p>'],
      ['<p>a|b</p><p>c|d</p>', '<p>a</p><hr><p>|d</p>'],
      ['<blockquote><p>a|</p></blockquote>', '<blockquote><p>a</p><hr><p>|</p></blockquote>'],
    ])('%s becomes %s', (source, result) => {
      expect(run(source, insertDivider)).toBe(result);
    });

    it('three hyphens at the start of a paragraph make one', () => {
      expect(type(open('<p>|</p>'), '---a')).toBe('<hr><p>a|</p>');
      expect(type(open('<p>a |</p>'), '---')).toBe('<p>a ---|</p>');
      expect(type(open('<h1>|</h1>'), '---')).toBe('<h1>---|</h1>');
    });

    it('can be selected, deleted, and followed by a new paragraph', () => {
      const view = open('<hr>');
      const select = () =>
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
      select();
      expect(insertDivider(view.state, undefined)).toBe(true);
      expect(press(view, 'Enter')).toBe('<hr><p>|</p>');
      const after = open('<p>a</p><hr><p>|</p>');
      press(after, 'Backspace');
      expect(after.state.selection).toBeInstanceOf(NodeSelection);
      expect(press(after, 'Backspace')).toBe('<p>a|</p>');
    });
  });

  describe('hard breaks', () => {
    it('Shift+Enter starts a line in the same block and keeps the format', () => {
      const view = open('<h2><strong>one|</strong></h2>');
      press(view, 'Enter', { shiftKey: true });
      expect(type(view, 'two')).toBe('<h2><strong>one</strong><br><strong>two|</strong></h2>');
    });

    it('replace the selected text, but not a divider', () => {
      expect(run('<p>a|b|c</p>', insertHardBreak)).toBe('<p>a<br>|c</p>');
      const view = open('<hr><p>a</p>');
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
      expect(insertHardBreak(view.state, undefined)).toBe(false);
    });
  });
});
