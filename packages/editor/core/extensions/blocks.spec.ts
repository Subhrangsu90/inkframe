import {
  createSetup,
  DEFAULT_EXTENSIONS,
  insertDivider,
  insertHardBreak,
  setHeading,
  setParagraph,
  toggleBlockquote,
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
        (item): item is ToolbarSelect => 'options' in item,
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
