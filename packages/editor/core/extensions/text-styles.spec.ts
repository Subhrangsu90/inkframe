import {
  clearFormatting,
  createSetup,
  DEFAULT_EXTENSIONS,
  editLink,
  isEditingLink,
  linkAt,
  makeTextLarger,
  makeTextSmaller,
  removeLink,
  setFont,
  setFontSize,
  setHighlight,
  setLink,
  setTextColor,
  toggleBold,
  toggleHighlight,
  toggleSubscript,
  toggleSuperscript,
  type ToolbarNumber,
  type ToolbarSelect,
} from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import { DOMParser, DOMSerializer } from 'prosemirror-model';
import { AllSelection, EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

describe('text styles', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  const html = ({ state }: EditorView) => {
    const box = document.createElement('div');
    box.append(DOMSerializer.fromSchema(schema).serializeFragment(state.doc.content));
    return box.innerHTML.replaceAll(/ target="_blank" rel="[^"]*"| style="[^"]*"/g, '');
  };
  const parse = (source: string) => {
    const box = document.createElement('div');
    box.innerHTML = source;
    return DOMParser.fromSchema(schema).parse(box);
  };
  function open(source: string, from?: number, to = from) {
    const doc = parse(source);
    const selection =
      from === undefined ? new AllSelection(doc) : TextSelection.create(doc, from, to);
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const state = EditorState.create({ doc, selection, plugins: [...plugins] });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    return view;
  }
  const run = (view: EditorView, command: Command) => command(view.state, view.dispatch, view);
  const can = (view: EditorView, command: Command) => command(view.state);
  const press = (view: EditorView, key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, ...more });
    return view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
  };
  const write = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      if (!view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert)))
        view.dispatch(insert());
    }
  };
  const paste = (view: EditorView, plain: string, source = '', forcedPlain = false) => {
    const event = {
      clipboardData: { getData: (type: string) => (type === 'text/html' ? source : plain) },
    } as unknown as ClipboardEvent;
    const slice = view.state.doc.slice(0);
    return view.someProp('handlePaste', (h) => h(view, event, slice, forcedPlain)) ?? false;
  };
  const items = DEFAULT_EXTENSIONS.flatMap(({ toolbar = [] }) => toolbar);
  const chosen = (view: EditorView, name: string) =>
    (items.find((item) => item.name === name) as ToolbarSelect).options.find((option) =>
      option.isActive(view.state),
    )?.label;
  const size = (view: EditorView) =>
    (items.find((item) => item.name === 'size') as ToolbarNumber).value(view.state);

  it('changes a value and removes it again', () => {
    const view = open('<p>one two</p>', 1, 4);
    run(view, setTextColor('red'));
    expect(html(view)).toBe('<p><span data-color="red">one</span> two</p>');
    run(view, setTextColor('blue-deep'));
    expect(html(view)).toBe('<p><span data-color="blue-deep">one</span> two</p>');
    expect(chosen(view, 'text-color')).toBe('Dark blue');
    run(view, setTextColor(null));
    expect(html(view)).toBe('<p>one two</p>');
    expect(chosen(view, 'text-color')).toBe('Automatic');
  });

  it('puts the text color inside the highlight, in any order', () => {
    const both = '<p><mark data-color="green"><span data-color="red">a</span></mark></p>';
    for (const order of [
      [setTextColor('red'), setHighlight('green')],
      [setHighlight('green'), setTextColor('red')],
    ]) {
      const view = open('<p>a</p>');
      for (const command of order) run(view, command);
      expect(html(view)).toBe(both);
    }
  });

  it('styles what is typed next, and goes on in the next paragraph', () => {
    const view = open('<p></p>', 1);
    run(view, setFont('georgia'));
    run(view, setFontSize(14));
    write(view, 'a');
    press(view, 'Enter');
    write(view, 'b');
    const styled = (text: string) =>
      `<p><span data-font="georgia"><span data-size="14">${text}</span></span></p>`;
    expect(html(view)).toBe(styled('a') + styled('b'));
  });

  it('does not take the size of a heading or inline code to the next paragraph', () => {
    const view = open('<h1>a</h1>', 2);
    run(view, setFontSize(30));
    write(view, 'b');
    press(view, 'Enter');
    write(view, 'c');
    expect(html(view)).toBe('<h1>a<span data-size="30">b</span></h1><p>c</p>');
    const code = open('<p><code>a</code></p>', 2);
    press(code, 'Enter');
    write(code, 'b');
    expect(html(code)).toBe('<p><code>a</code></p><p>b</p>');
  });

  it('shows the font and size of the text, also where nobody chose one', () => {
    expect(size(open('<h1>a</h1>', 1))).toBe(20);
    expect(size(open('<p>a</p>', 1))).toBe(11);
    expect(size(open('<h1>a</h1><p>b</p>'))).toBeUndefined();
    expect(chosen(open('<p>a</p>', 1), 'font')).toBe('Plex Sans');
    expect(chosen(open('<p><code>a</code></p>', 2), 'font')).toBe('Plex Mono');
    expect(chosen(open('<blockquote><p>a</p></blockquote>', 2), 'font')).toBe('Plex Serif');
    expect(chosen(open('<p>a<code>b</code></p>'), 'font')).toBeUndefined();
  });

  it('makes each piece of text larger from its own size, up to the limits', () => {
    const view = open('<h1>a</h1><p>b</p>');
    run(view, makeTextLarger);
    expect(html(view)).toBe(
      '<h1><span data-size="21">a</span></h1><p><span data-size="12">b</span></p>',
    );
    run(view, setFontSize(200));
    expect(size(view)).toBe(96);
    expect(can(view, makeTextLarger)).toBe(false);
    run(view, setFontSize(1));
    expect(size(view)).toBe(6);
    expect(can(view, makeTextSmaller)).toBe(false);
    run(view, setFontSize(10.3));
    expect(size(view)).toBe(10.5);
  });

  it('raises or lowers text, never both', () => {
    const view = open('<p>a</p>');
    run(view, toggleSubscript);
    run(view, toggleSuperscript);
    expect(html(view)).toBe('<p><sup>a</sup></p>');
    run(view, toggleSuperscript);
    expect(html(view)).toBe('<p>a</p>');
    const typed = open('<p></p>', 1);
    run(typed, toggleSubscript);
    run(typed, toggleSuperscript);
    write(typed, 'a');
    expect(html(typed)).toBe('<p><sup>a</sup></p>');
  });

  it.each([
    ['H~2~O', '<p>H<sub>2</sub>O</p>'],
    ['x^2^ ', '<p>x<sup>2</sup> </p>'],
    ['~~gone~~ ', '<p><s>gone</s> </p>'],
    ['~5 to ~6', '<p>~5 to ~6</p>'],
    ['^_^', '<p>^_^</p>'],
  ])('%s is read as it is meant', (text, result) => {
    const view = open('<p></p>', 1);
    write(view, text);
    expect(html(view)).toBe(result);
  });

  it('has the shortcuts of the plan', () => {
    const view = open('<p>a</p>');
    const ctrl = { ctrlKey: true };
    press(view, 'h', { ...ctrl, altKey: true, keyCode: 72 });
    press(view, '7', { ...ctrl, altKey: true, keyCode: 55 });
    press(view, '<', { ...ctrl, shiftKey: true, keyCode: 188 });
    expect(html(view)).toBe('<p><mark data-color="yellow"><small><sub>a</sub></small></mark></p>');
    press(view, '>', { ...ctrl, shiftKey: true, keyCode: 190 });
    expect(html(view)).toContain('<sup>a</sup>');
    press(view, '\\', { ...ctrl, keyCode: 220 });
    expect(html(view)).toBe('<p>a</p>');
    press(view, 'k', { ...ctrl, keyCode: 75 });
    expect(isEditingLink(view.state)).toBe(true);
  });

  it('switches the highlight off only when all the text has one', () => {
    const view = open('<p>a<mark data-color="teal">b</mark></p>');
    run(view, toggleHighlight);
    expect(html(view)).toBe('<p><mark data-color="yellow">ab</mark></p>');
    run(view, toggleHighlight);
    expect(html(view)).toBe('<p>ab</p>');
  });

  it('clears the formats and keeps links and blocks', () => {
    const view = open(
      '<h2><strong>a</strong> <a href="https://a.example"><em>b</em></a></h2><p>c</p>',
    );
    expect(can(view, clearFormatting)).toBe(true);
    run(view, clearFormatting);
    expect(html(view)).toBe('<h2>a <a href="https://a.example">b</a></h2><p>c</p>');
    expect(can(view, clearFormatting)).toBe(false);
    const typed = open('<p><strong>a</strong></p>', 2);
    run(typed, clearFormatting);
    write(typed, 'b');
    expect(html(typed)).toBe('<p><strong>a</strong>b</p>');
  });

  describe('links', () => {
    const a = '<a href="https://a.example">';

    it('makes the selected text a link, and typing after it is not in the link', () => {
      const view = open('<p>one</p>', 1, 4);
      run(view, setLink('https://a.example'));
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 4)));
      write(view, ' b');
      expect(html(view)).toBe(`<p>${a}one</a> b</p>`);
    });

    it('writes the address when nothing is selected', () => {
      const view = open('<p>to:</p>', 4);
      run(view, setLink('mailto:a@b.example'));
      expect(html(view)).toBe('<p>to:<a href="mailto:a@b.example">a@b.example</a></p>');
    });

    it('finds, changes and removes the whole link, also when a part of it is bold', () => {
      const view = open(`<p>x ${a}one <strong>two</strong></a> y</p>`, 5);
      expect(linkAt(view.state)).toEqual({ from: 3, to: 10, href: 'https://a.example' });
      run(view, setLink('https://b.example'));
      expect(html(view)).toBe(
        '<p>x <a href="https://b.example">one <strong>two</strong></a> y</p>',
      );
      run(view, removeLink);
      expect(html(view)).toBe('<p>x one <strong>two</strong> y</p>');
      expect(can(view, removeLink)).toBe(false);
    });

    it('refuses addresses that are not safe', () => {
      const view = open('<p>one</p>');
      expect(run(view, setLink('javascript:alert(1)'))).toBe(false);
      expect(html(view)).toBe('<p>one</p>');
      expect(html(open('<p><a href="javascript:alert(1)">x</a></p>'))).toBe('<p>x</p>');
    });

    it('turns a pasted address into a link', () => {
      const selected = open('<p>one two</p>', 1, 4);
      expect(paste(selected, 'https://a.example')).toBe(true);
      expect(html(selected)).toBe(`<p>${a}one</a> two</p>`);
      const empty = open('<p></p>', 1);
      expect(paste(empty, 'https://a.example')).toBe(true);
      expect(html(empty)).toBe(`<p>${a}https://a.example</a></p>`);
      expect(paste(open('<p></p>', 1), 'https://a.example', '<a>Title</a>')).toBe(false);
      // Ctrl+Shift+V asks for the text as it is.
      expect(paste(open('<p>a</p>'), 'https://a.example', '', true)).toBe(false);
      expect(paste(open('<p></p>', 1), 'see https://a.example')).toBe(false);
      expect(paste(open('<p><code>a</code></p>', 2), 'https://a.example')).toBe(false);
    });

    it('does not open the field where there is no text', () => {
      const view = open('<p>a</p><hr>', 1);
      expect(can(view, editLink)).toBe(true);
      expect(isEditingLink(view.state)).toBe(false);
    });
  });

  it('reads colors from other programs, and drops their sizes and fonts', () => {
    const word = 'color:#C00000;font-size:24.0pt;font-family:"Comic Sans MS"';
    expect(
      html(open(`<p><span style='${word}'>a</span><span style="color:#000">b</span></p>`)),
    ).toBe('<p><span data-color="red">a</span>b</p>');
  });

  it('comes back the same from what is copied', () => {
    const view = open('<p>a</p>');
    for (const command of [
      setFont('courier-new'),
      setFontSize(14.5),
      setHighlight('teal'),
      setTextColor('pink-deep'),
      setLink('https://a.example'),
      toggleSubscript,
      toggleBold,
    ]) {
      run(view, command);
    }
    const box = document.createElement('div');
    box.append(DOMSerializer.fromSchema(schema).serializeFragment(view.state.doc.content));
    expect(DOMParser.fromSchema(schema).parse(box).toJSON()).toEqual(view.state.doc.toJSON());
  });
});
