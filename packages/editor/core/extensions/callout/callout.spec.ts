import { createSetup, DEFAULT_EXTENSIONS, toggleCallout } from '@nib0-ui/editor/core';
import { CALLOUT_KINDS, schema } from '@nib0-ui/model';
import { DOMParser, DOMSerializer } from 'prosemirror-model';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

const note = (content: string, kind = 'info') =>
  `<div role="note" data-callout="${kind}">${content}</div>`;

describe('callouts', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  /** Opens HTML. A `|` is the cursor, and two are the ends of the selection. */
  function open(source: string) {
    const box = document.createElement('div');
    box.innerHTML = source;
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const doc = DOMParser.fromSchema(schema).parse(box);
    const state = EditorState.create({ doc, plugins: [...plugins] });
    const view = new EditorView(document.body.appendChild(document.createElement('div')), {
      state,
    });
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
      const selection = TextSelection.create(view.state.doc, ends[0], ends.at(-1));
      view.dispatch(view.state.tr.setSelection(selection));
    }
    return view;
  }
  const html = (view: EditorView) => {
    const { selection, tr } = view.state;
    const { doc } = selection.empty ? tr.insertText('|') : tr;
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
    return applies && html(view);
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
  const press = (view: EditorView, key: string) => {
    const event = new KeyboardEvent('keydown', { key });
    view.someProp('handleKeyDown', (handle) => handle(view, event));
    view.state.doc.check();
    return html(view);
  };

  it('the button puts blocks in one, and takes them out', () => {
    expect(run('<p>a|</p>', toggleCallout)).toBe(note('<p>a|</p>'));
    expect(run('<p>|a</p><h2>b</h2><ul><li><p>c|</p></li></ul><p>d</p>', toggleCallout)).toBe(
      `${note('<p>a</p><h2>b</h2><ul><li><p>c</p></li></ul>')}<p>d</p>`,
    );
    expect(run(note('<p>a|</p><p>b</p>', 'danger'), toggleCallout)).toBe(
      `<p>a|</p>${note('<p>b</p>', 'danger')}`,
    );
    expect(run(`<p>|a</p>${note('<p>b</p>', 'danger')}<p>c|</p>`, toggleCallout)).toBe(
      note('<p>a</p><p>b</p><p>c</p>'),
    );
  });

  it.each([
    ['NOTE', 'info'],
    ['tip', 'success'],
    ['Warning', 'warning'],
    ['CAUTION', 'danger'],
  ])('"> [!%s]" makes one, as in Markdown', (name, kind) => {
    const view = open('<p>|</p>');
    expect(type(view, `> [!${name}]`)).toBe(note('<p>|</p>', kind));
    expect(type(view, 'x')).toBe(note('<p>x|</p>', kind));
  });

  it('Backspace right after takes it back, and other text stays as it is', () => {
    const view = open('<p>|</p>');
    type(view, '> [!note]');
    expect(press(view, 'Backspace')).toBe('<blockquote><p>[!note]|</p></blockquote>');
    expect(type(open('<p>|</p>'), '[!note]')).toBe('<p>[!note]|</p>');
    expect(type(open('<p>|</p>'), '> [!loud]')).toBe('<blockquote><p>[!loud]|</p></blockquote>');
    const second = '<blockquote><p>a</p><p>|</p></blockquote>';
    expect(type(open(second), '[!tip]')).toContain('[!tip]');
  });

  it('Enter on an empty line and Backspace at the start leave it', () => {
    expect(press(open(note('<p>a</p><p>|</p>')), 'Enter')).toBe(`${note('<p>a</p>')}<p>|</p>`);
    expect(press(open(`<p>x</p>${note('<p>|a</p>')}`), 'Backspace')).toBe('<p>x</p><p>|a</p>');
  });

  it('shows its kind, and changes it without a new element', () => {
    const view = open(note('<p>a|</p>', 'warning'));
    const dom = view.dom.querySelector<HTMLElement>('[data-callout]')!;
    const kinds = dom.querySelector('select')!;
    const icon = () => dom.querySelector('path')!.getAttribute('d');
    expect(dom.getAttribute('role')).toBe('note');
    expect(dom.getAttribute('aria-label')).toBe('Warning');
    expect([...kinds.options].map(({ value }) => value)).toEqual([...CALLOUT_KINDS]);
    expect(kinds.value).toBe('warning');
    const before = icon();
    kinds.value = 'success';
    kinds.dispatchEvent(new Event('change'));
    expect(html(view)).toBe(note('<p>a|</p>', 'success'));
    expect(view.dom.querySelector('[data-callout]')).toBe(dom);
    expect([dom.dataset['callout'], dom.getAttribute('aria-label')]).toEqual([
      'success',
      'Success',
    ]);
    expect(icon()).not.toBe(before);

    view.setProps({ editable: () => false });
    kinds.value = 'danger';
    kinds.dispatchEvent(new Event('change'));
    expect(html(view)).toBe(note('<p>a|</p>', 'success'));
  });
});
