import {
  createSetup,
  decreaseIndent,
  DEFAULT_EXTENSIONS,
  increaseIndent,
  setAlignment,
  setFont,
  setHeading,
  setLineSpacing,
  setParagraph,
  toggleList,
  type ToolbarSelect,
} from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import type { Attrs, Node } from 'prosemirror-model';
import { EditorState, NodeSelection, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

const { paragraph, heading, list, list_item: listItem, divider, blockquote } = schema.nodes;
const p = (text: string, attrs: Attrs = {}) =>
  paragraph.create(attrs, text ? schema.text(text) : null);
const h = (text: string, attrs: Attrs) => heading.create(attrs, schema.text(text));
const li = (...blocks: Node[]) => listItem.create(null, blocks);
const ul = (...items: Node[]) => list.create(null, items);

describe('paragraph format', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  /** Selects from the start or end of the text `from` to the end of `to`. */
  function open(blocks: Node[], from: string, to = from, atStart = from !== to) {
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const doc = schema.node('doc', null, blocks);
    let [start, end] = [1, 1];
    doc.descendants((node, pos) => {
      if (node.text === from) start = pos + (atStart ? 0 : from.length);
      if (node.text === to) end = pos + (from === to && atStart ? 0 : to.length);
    });
    const selection = TextSelection.create(doc, start, end);
    const state = EditorState.create({ doc, selection, plugins: [...plugins] });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    return view;
  }
  /** Each block of text with the formats it has. */
  const formats = (view: EditorView) => {
    const found: [string, Attrs][] = [];
    view.state.doc.check();
    view.state.doc.descendants((node) => {
      if (!node.isTextblock) return;
      const set = Object.entries(node.attrs).filter(([, value]) => value !== null);
      found.push([node.textContent, Object.fromEntries(set)]);
    });
    return found;
  };
  const run = (view: EditorView, command: Command) => {
    const before = view.state.doc;
    const applies = command(view.state, undefined, view);
    expect(view.state.doc).toBe(before);
    expect(command(view.state, view.dispatch, view)).toBe(applies);
    return applies;
  };
  const press = (view: EditorView, key: string, more: KeyboardEventInit = { ctrlKey: true }) =>
    !!view.someProp('handleKeyDown', (handle) =>
      handle(
        view,
        new KeyboardEvent('keydown', { key, keyCode: key.toUpperCase().charCodeAt(0), ...more }),
      ),
    );
  const type = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      if (!view.someProp('handleTextInput', (f) => f(view, from, to, letter, insert))) {
        view.dispatch(insert());
      }
    }
  };
  const chosen = (view: EditorView, name: string) => {
    const select = DEFAULT_EXTENSIONS.flatMap(({ toolbar = [] }) => toolbar).find(
      (item) => item.name === name,
    ) as ToolbarSelect;
    return select.options.filter(({ isActive }) => isActive(view.state)).map((o) => o.label);
  };

  it('aligns every selected block, also in lists and quotes', () => {
    const view = open(
      [p('a'), h('b', { level: 2 }), blockquote.create(null, p('c')), ul(li(p('d'))), p('e')],
      'a',
      'd',
    );
    expect(run(view, setAlignment('center'))).toBe(true);
    expect(run(view, setAlignment('center'))).toBe(false);
    expect(formats(view)).toEqual([
      ['a', { align: 'center' }],
      ['b', { level: 2, align: 'center' }],
      ['c', { align: 'center' }],
      ['d', { align: 'center' }],
      ['e', {}],
    ]);
    expect(run(view, setAlignment(null))).toBe(true);
    expect(formats(view)[0]).toEqual(['a', {}]);
  });

  it.each([
    ['l', undefined],
    ['e', 'center'],
    ['r', 'right'],
    ['j', 'justify'],
  ])('Ctrl+%s, with and without Shift, aligns and never reaches the browser', (key, align) => {
    for (const more of [{ ctrlKey: true }, { ctrlKey: true, shiftKey: true }]) {
      const view = open([p('a', { align: key === 'l' ? 'center' : null })], 'a');
      const name = more.shiftKey ? key.toUpperCase() : key;
      expect(press(view, name, more)).toBe(true);
      expect(formats(view)).toEqual([['a', align ? { align } : {}]]);
      // Ctrl+R would load the page again.
      expect(press(view, name, more)).toBe(true);
    }
  });

  it('the lists show what all selected blocks have in common', () => {
    const blocks = [p('a', { align: 'right' }), p('b'), h('c', { level: 1, line_spacing: 2 })];
    expect(chosen(open(blocks, 'a'), 'align')).toEqual(['Right']);
    expect(chosen(open(blocks, 'b'), 'align')).toEqual(['Left']);
    expect(chosen(open(blocks, 'a', 'b'), 'align')).toEqual([]);
    expect(chosen(open(blocks, 'b'), 'line-spacing')).toEqual(['1.15']);
    expect(chosen(open(blocks, 'c'), 'line-spacing')).toEqual(['Double']);
    expect(chosen(open([h('d', { level: 1 })], 'd'), 'line-spacing')).toEqual([]);
  });

  it('nothing applies to a divider', () => {
    const view = open([divider.create(), p('a')], 'a');
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
    for (const command of [setAlignment('center'), setLineSpacing(2), increaseIndent]) {
      expect(run(view, command)).toBe(false);
    }
  });

  it('indents in eight steps, and back', () => {
    const view = open([p('a')], 'a');
    for (let step = 1; step <= 8; step++) {
      expect(run(view, increaseIndent)).toBe(true);
      expect(formats(view)).toEqual([['a', { indent: step * 36 }]]);
    }
    expect(run(view, increaseIndent)).toBe(false);
    expect(press(view, ']')).toBe(true);
    for (let step = 7; step >= 0; step--) expect(press(view, '[')).toBe(true);
    expect(formats(view)).toEqual([['a', {}]]);
    expect(run(view, decreaseIndent)).toBe(false);
    expect(press(view, '[')).toBe(true);
  });

  it('nests and lifts items in a list, and leaves lists alone in a larger selection', () => {
    const view = open([ul(li(p('a')), li(p('b')))], 'b');
    expect(run(view, increaseIndent)).toBe(true);
    expect(formats(view)).toEqual([
      ['a', {}],
      ['b', {}],
    ]);
    expect(view.state.doc.firstChild!.childCount).toBe(1);
    expect(run(view, decreaseIndent)).toBe(true);
    expect(view.state.doc.firstChild!.childCount).toBe(2);
    expect(run(open([ul(li(p('a')))], 'a'), increaseIndent)).toBe(false);

    const both = open([p('a'), ul(li(p('b')))], 'a', 'b');
    expect(run(both, increaseIndent)).toBe(true);
    expect(formats(both)).toEqual([
      ['a', { indent: 36 }],
      ['b', {}],
    ]);
  });

  it('Backspace at the start takes the indent away, one step at a time', () => {
    const none = {};
    const view = open([p('a'), p('b', { indent: 72 })], 'b', 'b', true);
    press(view, 'Backspace', none);
    expect(formats(view)[1]).toEqual(['b', { indent: 36 }]);
    press(view, 'Backspace', none);
    expect(formats(view)[1]).toEqual(['b', {}]);
    // Then it joins the paragraph above. The browser removes a letter elsewhere.
    expect(press(open([p('b', { indent: 72 })], 'b'), 'Backspace', none)).toBe(false);
    const title = open([h('b', { level: 1, indent: 36 })], 'b', 'b', true);
    press(title, 'Backspace', none);
    expect(formats(title)).toEqual([['b', { level: 1 }]]);
  });

  it('a block that becomes another kind keeps its format', () => {
    const format = { align: 'center', indent: 36, line_spacing: 2 };
    const view = open([p('a', format), h('b', { level: 3, align: 'right' })], 'a', 'b');
    expect(run(view, setHeading(2))).toBe(true);
    expect(run(view, setHeading(2))).toBe(false);
    expect(formats(view)).toEqual([
      ['a', { level: 2, ...format }],
      ['b', { level: 2, align: 'right' }],
    ]);
    expect(run(view, setParagraph)).toBe(true);
    expect(formats(view)).toEqual([
      ['a', format],
      ['b', { align: 'right' }],
    ]);
    const typed = open([p('', format)], '');
    type(typed, '## ');
    expect(formats(typed)).toEqual([['', { level: 2, ...format }]]);
  });

  it('a block that becomes an item loses only its indent', () => {
    const view = open([p('a', { align: 'center', indent: 72 })], 'a');
    expect(run(view, toggleList('bullet'))).toBe(true);
    expect(formats(view)).toEqual([['a', { align: 'center' }]]);
    const typed = open([p('', { line_spacing: 2, indent: 36 })], '');
    type(typed, '- ');
    expect(formats(typed)).toEqual([['', { line_spacing: 2 }]]);
  });

  it('Enter goes on with the same format, also in a list and after a heading', () => {
    const format = { align: 'right', indent: 36, line_spacing: 1.5 };
    const enter = (blocks: Node[]) => {
      const view = open(blocks, 'a');
      press(view, 'Enter', {});
      return formats(view);
    };
    expect(enter([p('a', format)])).toEqual([
      ['a', format],
      ['', format],
    ]);
    expect(enter([h('a', { level: 1, align: 'center' })])).toEqual([
      ['a', { level: 1, align: 'center' }],
      ['', { align: 'center' }],
    ]);
    expect(enter([ul(li(p('a', { line_spacing: 2 })))])).toEqual([
      ['a', { line_spacing: 2 }],
      ['', { line_spacing: 2 }],
    ]);
  });

  it('keeps the font chosen for what is typed next', () => {
    const view = open([p('')], '');
    run(view, setFont('georgia'));
    run(view, setAlignment('center'));
    run(view, increaseIndent);
    type(view, 'x');
    expect(view.state.doc.firstChild!.firstChild!.marks.map((m) => m.type.name)).toEqual([
      'font_family',
    ]);
    // Also on the next line.
    press(view, 'Enter', {});
    type(view, 'y');
    expect(view.state.doc.lastChild!.firstChild!.marks.length).toBe(1);
  });
});
