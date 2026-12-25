import {
  changeSetup,
  createExtension,
  createSetup,
  indentItem,
  insertDivider,
  decreaseIndent,
  increaseIndent,
  insertHardBreak,
  setAlignment,
  setLineSpacing,
  insertSlashItem,
  outdentItem,
  setHeading,
  setParagraph,
  slashQuery,
  toggleCallout,
  toggleCodeBlock,
  toggleBlockquote,
  DEFAULT_EXTENSIONS,
  history,
  toggleBold,
  toggleCode,
  toggleItalic,
  toggleList,
  toggleStrike,
  toggleTask,
  toggleUnderline,
  type EditorExtension,
  type ToolbarButton,
  clearFormatting,
  makeTextLarger,
  removeLink,
  setFont,
  setFontSize,
  setHighlight,
  setLink,
  setTextColor,
  toggleHighlight,
  toggleSubscript,
  toggleSuperscript,
} from '@nib0-ui/editor/core';
import { schema, validateDocument } from '@nib0-ui/model';
import { createYDoc, getBody, type YDoc } from '@nib0-ui/model/ydoc';
import { deleteSelection, joinBackward, splitBlock, toggleMark } from 'prosemirror-commands';
import {
  AllSelection,
  EditorState,
  NodeSelection,
  TextSelection,
  type Command,
} from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { redo, undo } from 'y-prosemirror';
import { applyUpdate, encodeStateAsUpdate, encodeStateVector, XmlElement, XmlText } from 'yjs';
import { collaboration } from './collaboration';

/** Swaps what each side is missing, as the server will after a reconnect. */
function sync(a: YDoc, b: YDoc): void {
  const forB = encodeStateAsUpdate(a, encodeStateVector(b));
  const forA = encodeStateAsUpdate(b, encodeStateVector(a));
  applyUpdate(b, forB, 'remote');
  applyUpdate(a, forA, 'remote');
}

const star = createExtension({
  name: 'star',
  marks: { star: { parseDOM: [{ tag: 'b' }], toDOM: () => ['b', 0] } },
});

/** Yjs keeps formats for text only. A line break's own format can't be seen. */
const withoutBreakMarks = (json: unknown): unknown =>
  JSON.parse(JSON.stringify(json), (_key, value) =>
    value?.type === 'hard_break' ? { type: 'hard_break' } : value,
  );

describe('collaboration', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  function open(ydoc = createYDoc(), extensions: readonly EditorExtension[] = [history]) {
    const stops: boolean[] = [];
    const binding = collaboration(ydoc, { onUnknownContent: (shown) => stops.push(shown) });
    let setup = createSetup([...extensions, binding]);
    const view = new EditorView(document.createElement('div'), {
      state: EditorState.create({ schema: setup.schema, plugins: [...setup.plugins] }),
    });
    const change = (next: readonly EditorExtension[]) => {
      setup = createSetup([...next, binding], setup);
      const state = changeSetup(view.state, setup);
      if (!state) throw new Error('The document needs the old extensions.');
      view.updateState(state);
    };
    cleanups.push(() => {
      view.destroy();
      ydoc.destroy();
    });
    return { ydoc, view, change, stops };
  }

  const paragraphs = (view: EditorView) =>
    view.state.doc.content.content.map((node) => node.textContent);
  const typeAtStart = (view: EditorView, text: string) =>
    view.dispatch(view.state.tr.insertText(text, 1));
  const typeAtEnd = (view: EditorView, text: string) =>
    view.dispatch(view.state.tr.insertText(text, view.state.doc.content.size - 1));
  const press = (view: EditorView, key: string) => {
    const event = new KeyboardEvent('keydown', { key, ctrlKey: true, cancelable: true });
    return view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
  };

  it('writes typing into the Yjs document', () => {
    const { ydoc, view } = open();
    typeAtStart(view, 'Hello');
    expect(getBody(ydoc).toString()).toBe('<paragraph>Hello</paragraph>');
  });

  it('opening an empty document writes nothing to it', () => {
    const { ydoc, view } = open();
    expect(paragraphs(view)).toEqual(['']);
    expect(getBody(ydoc).length).toBe(0);
  });

  it('shows a document that already has text', () => {
    const first = open();
    typeAtStart(first.view, 'Hello');
    const second = createYDoc();
    sync(first.ydoc, second);
    expect(paragraphs(open(second).view)).toEqual(['Hello']);
  });

  it('two editors that both typed while apart end up the same', () => {
    const a = open();
    const b = open();
    typeAtStart(a.view, 'middle');
    sync(a.ydoc, b.ydoc);

    typeAtStart(a.view, 'start ');
    typeAtEnd(b.view, ' end');
    b.view.dispatch(b.view.state.tr.split(b.view.state.doc.content.size - 1));
    typeAtEnd(b.view, 'new');
    sync(a.ydoc, b.ydoc);

    expect(paragraphs(a.view)).toEqual(['start middle end', 'new']);
    expect(b.view.state.doc.toJSON()).toEqual(a.view.state.doc.toJSON());
    expect(validateDocument(a.view.state.doc.toJSON()).ok).toBe(true);
  });

  it("undo reverts only this person's edits", () => {
    const a = open();
    const b = open();
    typeAtStart(a.view, 'mine');
    sync(a.ydoc, b.ydoc);
    typeAtEnd(b.view, ' theirs');
    sync(a.ydoc, b.ydoc);

    undo(a.view.state);
    expect(paragraphs(a.view)).toEqual([' theirs']);
    redo(a.view.state);
    expect(paragraphs(a.view)).toEqual(['mine theirs']);
  });

  it('has toolbar buttons that know whether there is something to undo or redo', () => {
    const { ydoc, view } = open();
    const [undo, redo] = (collaboration(ydoc).toolbar as ToolbarButton[]).map(
      ({ command }) => command,
    );
    const can = () => [undo(view.state), redo(view.state)];
    expect(can()).toEqual([false, false]);
    typeAtStart(view, 'a');
    expect(can()).toEqual([true, false]);
    // Asking must not undo anything.
    expect(paragraphs(view)).toEqual(['a']);
    undo(view.state, view.dispatch, view);
    expect(paragraphs(view).join('')).toBe('');
    expect(can()).toEqual([false, true]);
    redo(view.state, view.dispatch, view);
    expect(paragraphs(view)).toEqual(['a']);
  });

  it('handles the undo and redo keys even with nothing to undo', () => {
    const { view } = open();
    expect(press(view, 'z')).toBe(true);
    expect(press(view, 'y')).toBe(true);
    typeAtStart(view, 'Hello');
    press(view, 'z');
    expect(paragraphs(view)).toEqual(['']);
    press(view, 'y');
    expect(paragraphs(view)).toEqual(['Hello']);
  });

  describe('when the list of extensions changes', () => {
    const other = createExtension({ name: 'other' });

    // The second list also changes the schema, so the whole state is created again.
    for (const [name, next] of [
      ['a plain extension', [other]],
      ['an extension with its own content', [star]],
    ] as const) {
      it(`${name}: keeps syncing, the cursor and undo`, () => {
        const a = open();
        const b = open();
        typeAtStart(a.view, 'one');
        a.view.dispatch(a.view.state.tr.setSelection(TextSelection.create(a.view.state.doc, 2)));
        a.change(next);
        expect(a.view.state.selection.from).toBe(2);

        sync(a.ydoc, b.ydoc);
        typeAtEnd(b.view, ' theirs');
        sync(a.ydoc, b.ydoc);
        expect(paragraphs(a.view)).toEqual(['one theirs']);

        press(a.view, 'z');
        expect(paragraphs(a.view)).toEqual([' theirs']);
        press(a.view, 'y');
        expect(paragraphs(a.view)).toEqual(['one theirs']);

        // Edits made after the change can be undone too.
        typeAtStart(a.view, 'new ');
        press(a.view, 'z');
        expect(paragraphs(a.view)[0]).not.toContain('new');
        sync(a.ydoc, b.ydoc);
        expect(paragraphs(b.view)).toEqual(paragraphs(a.view));
      });
    }

    it('writes nothing to an empty document', () => {
      const { ydoc, change } = open();
      change([star]);
      expect(getBody(ydoc).length).toBe(0);
    });
  });

  it('two people can use content that an extension added', () => {
    const a = open(createYDoc(), [star]);
    const b = open(createYDoc(), [star]);
    typeAtStart(a.view, 'Hello');
    sync(a.ydoc, b.ydoc);

    const { doc, tr, schema } = a.view.state;
    a.view.dispatch(tr.setSelection(TextSelection.create(doc, 1, 4)));
    toggleMark(schema.marks['star'])(a.view.state, a.view.dispatch);
    typeAtEnd(b.view, ' there');
    sync(a.ydoc, b.ydoc);

    expect(b.view.dom.querySelector('b')?.textContent).toBe('Hel');
    expect(paragraphs(a.view)).toEqual(['Hello there']);
    expect(b.view.state.doc.toJSON()).toEqual(a.view.state.doc.toJSON());
  });

  it('formats that two people add at the same moment are both kept', () => {
    const a = open(createYDoc(), DEFAULT_EXTENSIONS);
    const b = open(createYDoc(), DEFAULT_EXTENSIONS);
    typeAtStart(a.view, 'Hello world');
    sync(a.ydoc, b.ydoc);
    const toggles = [
      toggleBold,
      toggleItalic,
      toggleUnderline,
      toggleStrike,
      toggleCode,
      toggleSubscript,
      toggleSuperscript,
      toggleHighlight,
      setHighlight('blue'),
      setTextColor('red'),
      setTextColor('green-deep'),
      setTextColor(null),
      setFont('georgia'),
      setFont('arial'),
      setFontSize(20),
      makeTextLarger,
      setLink('https://a.example'),
      setLink('https://b.example'),
      removeLink,
      clearFormatting,
    ];

    // The same "random" steps each time, so a failure can be repeated.
    let seed = 1;
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (let round = 0; round < 120; round++) {
      for (const { view } of [a, b]) {
        const { size } = view.state.doc.content;
        const [from, to] = [1 + random(size - 1), 1 + random(size - 1)];
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
        toggles[random(toggles.length)](view.state, view.dispatch, view);
        if (random(3) === 0) view.dispatch(view.state.tr.insertText('x', from));
      }
      sync(a.ydoc, b.ydoc);
      expect(b.view.state.doc.toJSON()).toEqual(a.view.state.doc.toJSON());
      // The server holds back a document that is not valid.
      expect(validateDocument(a.view.state.doc.toJSON()).ok).toBe(true);
    }
    expect(a.stops).toEqual([]);
    // Two hundred changes, which take long on a busy computer.
  }, 20_000);

  it('words that two people color at the same moment get one color at most', () => {
    const a = open(createYDoc(), DEFAULT_EXTENSIONS);
    const b = open(createYDoc(), DEFAULT_EXTENSIONS);
    typeAtStart(a.view, 'Hello world');
    sync(a.ydoc, b.ydoc);
    const choose = (view: EditorView, from: number, to: number, command: Command) => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
      command(view.state, view.dispatch, view);
    };
    choose(a.view, 1, 9, setTextColor('red'));
    choose(b.view, 4, 12, setTextColor('blue'));
    sync(a.ydoc, b.ydoc);
    expect(b.view.state.doc.toJSON()).toEqual(a.view.state.doc.toJSON());
    // Yjs can leave a part of overlapping words without a color, never with two.
    a.view.state.doc.descendants((node) => {
      if (node.isText) expect(node.marks.length).toBeLessThanOrEqual(1);
    });
    expect(a.view.state.doc.textContent).toBe('Hello world');
    expect(validateDocument(a.view.state.doc.toJSON()).ok).toBe(true);
    expect(a.stops).toEqual([]);
  });

  it('a color or an address that this version does not know stops the editor', () => {
    for (const [name, attrs] of [
      ['text_color', { color: 'mauve' }],
      ['link', { href: 'javascript:alert(1)' }],
    ] as const) {
      const ydoc = createYDoc();
      const paragraph = new XmlElement('paragraph');
      const text = new XmlText();
      text.applyDelta([{ insert: 'New', attributes: { [name]: attrs } }]);
      paragraph.insert(0, [text]);
      getBody(ydoc).insert(0, [paragraph]);
      expect(open(ydoc, DEFAULT_EXTENSIONS).stops).toEqual([false]);
    }
  });

  describe('blocks', () => {
    const at = (view: EditorView, from: number, to = from) =>
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
    const html = (view: EditorView) =>
      view.dom.innerHTML
        .replaceAll('<br class="ProseMirror-trailingBreak">', '')
        .replace(/ data-placeholder="[^"]*"/, '');
    const pressing =
      (key: string): Command =>
      (_state, _dispatch, view) =>
        view!.someProp('handleKeyDown', (handle) =>
          handle(view!, new KeyboardEvent('keydown', { key, cancelable: true })),
        ) ?? false;
    const both = (text: string) => {
      const a = open(createYDoc(), DEFAULT_EXTENSIONS);
      const b = open(createYDoc(), DEFAULT_EXTENSIONS);
      typeAtStart(a.view, text);
      sync(a.ydoc, b.ydoc);
      return { a, b };
    };

    it('the other person sees every kind of block, and undo takes it back', () => {
      const { a, b } = both('Title');
      setHeading(2)(a.view.state, a.view.dispatch);
      at(a.view, 6);
      insertDivider(a.view.state, a.view.dispatch);
      toggleBlockquote(a.view.state, a.view.dispatch);
      a.view.dispatch(a.view.state.tr.insertText('one'));
      insertHardBreak(a.view.state, a.view.dispatch);
      a.view.dispatch(a.view.state.tr.insertText('two'));
      sync(a.ydoc, b.ydoc);
      const all = '<h2>Title</h2><hr><blockquote><p>one<br>two</p></blockquote>';
      expect(html(b.view)).toBe(all);
      expect(b.stops).toEqual([]);

      press(a.view, 'z');
      sync(a.ydoc, b.ydoc);
      // Quick edits are one step, so the text goes too.
      expect(html(b.view)).toBe('<p></p>');
      press(a.view, 'y');
      sync(a.ydoc, b.ydoc);
      expect(html(b.view)).toBe(all);
    });

    it('typing in a heading survives a change of its level at the same moment', () => {
      const { a, b } = both('Title');
      setHeading(1)(a.view.state, a.view.dispatch);
      sync(a.ydoc, b.ydoc);
      setHeading(3)(a.view.state, a.view.dispatch);
      typeAtEnd(b.view, ' of the page');
      sync(a.ydoc, b.ydoc);
      expect(html(a.view)).toBe('<h3>Title of the page</h3>');
      expect(html(b.view)).toBe(html(a.view));
    });

    it('typing survives a change of the format at the same moment, and two formats are both kept', () => {
      const { a, b } = both('One');
      const run = ({ view }: typeof a, command: Command) => command(view.state, view.dispatch);
      run(a, setAlignment('center'));
      run(a, increaseIndent);
      run(b, setLineSpacing(2));
      typeAtEnd(b.view, ' and two');
      sync(a.ydoc, b.ydoc);
      expect(a.view.state.doc.toJSON()).toEqual({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { align: 'center', indent: 36, line_spacing: 2 },
            content: [{ type: 'text', text: 'One and two' }],
          },
        ],
      });
      expect(b.view.state.doc.toJSON()).toEqual(a.view.state.doc.toJSON());

      run(a, setAlignment(null));
      run(a, decreaseIndent);
      sync(a.ydoc, b.ydoc);
      expect(getBody(b.ydoc).toString()).toBe(
        '<paragraph line_spacing="2">One and two</paragraph>',
      );
      expect([...a.stops, ...b.stops]).toEqual([]);
    });

    it('writes no format for a block that has none', () => {
      const { a } = both('One');
      expect(getBody(a.ydoc).toString()).toBe('<paragraph>One</paragraph>');
    });

    // Yjs can't rename a block, so the binding makes a new one. See decision 0013.
    it('known limit: a change of style replaces the block', () => {
      const typing = both('Title');
      setHeading(1)(typing.a.view.state, typing.a.view.dispatch);
      typeAtEnd(typing.b.view, ' lost');
      sync(typing.a.ydoc, typing.b.ydoc);
      expect(html(typing.a.view)).toBe('<h1>Title</h1>');

      const twice = both('Title');
      setHeading(1)(twice.a.view.state, twice.a.view.dispatch);
      setHeading(1)(twice.b.view.state, twice.b.view.dispatch);
      sync(twice.a.ydoc, twice.b.ydoc);
      expect(html(twice.a.view)).toBe('<h1>Title</h1><h1>Title</h1>');
      expect(html(twice.b.view)).toBe(html(twice.a.view));
    });

    it('a quote that two people empty together disappears', () => {
      const { a, b } = both('one');
      a.view.dispatch(a.view.state.tr.split(4));
      typeAtEnd(a.view, 'two');
      a.view.dispatch(a.view.state.tr.setSelection(new AllSelection(a.view.state.doc)));
      toggleBlockquote(a.view.state, a.view.dispatch);
      a.view.dispatch(
        a.view.state.tr.insert(a.view.state.doc.content.size, schema.node('paragraph')),
      );
      sync(a.ydoc, b.ydoc);
      expect(html(b.view)).toBe('<blockquote><p>one</p><p>two</p></blockquote><p></p>');
      a.view.dispatch(a.view.state.tr.delete(1, 6));
      b.view.dispatch(b.view.state.tr.delete(6, 11));
      sync(a.ydoc, b.ydoc);
      sync(a.ydoc, b.ydoc);
      expect(html(a.view)).toBe('<p></p>');
      expect(html(b.view)).toBe('<p></p>');
      expect(getBody(a.ydoc).toString()).toBe('<paragraph></paragraph>');
    });

    it('a selected block that someone else deletes does not stop the editor', () => {
      const { a, b } = both('one');
      at(a.view, 4);
      insertDivider(a.view.state, a.view.dispatch);
      typeAtEnd(a.view, 'two');
      sync(a.ydoc, b.ydoc);
      b.view.dispatch(b.view.state.tr.setSelection(NodeSelection.create(b.view.state.doc, 5)));

      // A change elsewhere keeps the selection.
      typeAtStart(a.view, 'x');
      sync(a.ydoc, b.ydoc);
      expect(b.view.state.selection).toBeInstanceOf(NodeSelection);
      expect(b.view.state.selection.from).toBe(6);

      a.view.dispatch(a.view.state.tr.delete(6, 7));
      sync(a.ydoc, b.ydoc);
      expect(html(b.view)).toBe('<p>xone</p><p>two</p>');
      expect(b.view.state.selection).toBeInstanceOf(TextSelection);
      typeAtEnd(b.view, '!');
      sync(a.ydoc, b.ydoc);
      expect(html(a.view)).toBe('<p>xone</p><p>two!</p>');
    });

    it('typing in a list survives a change of its kind and a check at the same moment', () => {
      const { a, b } = both('Buy milk');
      toggleList('bullet')(a.view.state, a.view.dispatch);
      sync(a.ydoc, b.ydoc);
      toggleList('task')(a.view.state, a.view.dispatch);
      toggleTask(a.view.state, a.view.dispatch);
      b.view.dispatch(b.view.state.tr.insertText(' and bread', 11));
      sync(a.ydoc, b.ydoc);
      const list = a.view.state.doc.child(0);
      expect([list.attrs['kind'], list.child(0).attrs['checked'], list.textContent]).toEqual([
        'task',
        true,
        'Buy milk and bread',
      ]);
      expect(b.view.state.doc.toJSON()).toEqual(a.view.state.doc.toJSON());
      expect(b.view.dom.querySelector('input')?.checked).toBe(true);
    });

    it('the slash menu stays open, and at its place, while someone else types', () => {
      const { a, b } = both('one');
      a.view.dispatch(a.view.state.tr.split(4));
      at(a.view, 6);
      const insert = () => a.view.state.tr.insertText('/');
      a.view.someProp('handleTextInput', (h) => h(a.view, 6, 6, '/', insert));
      a.view.dispatch(a.view.state.tr.insertText('q'));
      sync(a.ydoc, b.ydoc);
      typeAtStart(b.view, 'more than ');
      sync(a.ydoc, b.ydoc);
      expect(slashQuery(a.view.state)).toEqual({ from: 16, to: 18, text: 'q' });
      const quote = DEFAULT_EXTENSIONS.flatMap(({ slashItems = [] }) => slashItems).find(
        ({ name }) => name === 'blockquote',
      )!;
      insertSlashItem(quote)(a.view.state, a.view.dispatch);
      sync(a.ydoc, b.ydoc);
      expect(html(b.view)).toBe('<p>more than one</p><blockquote><p></p></blockquote>');
      expect(html(a.view)).toBe(html(b.view));
    });

    /** Changes the block of this type around the cursor, as its own controls do. */
    const change =
      (name: string, attrs: object): Command =>
      ({ selection: { $from }, tr }, dispatch) => {
        for (let depth = $from.depth; depth > 0; depth--) {
          const node = $from.node(depth);
          if (node.type.name !== name) continue;
          for (const [attr, value] of Object.entries(attrs)) {
            tr.setNodeAttribute($from.before(depth), attr, value);
          }
          dispatch?.(tr);
          return true;
        }
        return false;
      };

    it('typing in code or a callout survives a change of its settings at the same moment', () => {
      const run = ({ view }: { view: EditorView }, command: Command) =>
        expect(command(view.state, view.dispatch, view)).toBe(true);
      const code = both('a();');
      run(code.a, toggleCodeBlock);
      sync(code.a.ydoc, code.b.ydoc);
      expect(code.b.view.state.doc.firstChild?.attrs).toEqual({
        language: null,
        line_numbers: true,
        wrap: false,
      });
      run(code.a, change('code_block', { language: 'go', wrap: true }));
      run(code.b, change('code_block', { line_numbers: false }));
      typeAtEnd(code.b.view, '\n\n  b();');
      sync(code.a.ydoc, code.b.ydoc);
      for (const { view } of [code.a, code.b]) {
        expect(view.state.doc.firstChild?.textContent).toBe('a();\n\n  b();');
        expect(view.state.doc.firstChild?.attrs).toEqual({
          language: 'go',
          line_numbers: false,
          wrap: true,
        });
      }

      const note = both('One');
      run(note.a, toggleCallout);
      sync(note.a.ydoc, note.b.ydoc);
      run(note.a, change('callout', { kind: 'danger' }));
      note.b.view.dispatch(note.b.view.state.tr.insertText(' two', 5));
      sync(note.a.ydoc, note.b.ydoc);
      for (const { view } of [note.a, note.b]) {
        expect(view.state.doc.firstChild?.attrs).toEqual({ kind: 'danger' });
        expect(view.state.doc.textContent).toBe('One two');
      }
      expect([code, note].flatMap(({ a, b }) => [...a.stops, ...b.stops])).toEqual([]);
    });

    it('random edits by two people always end the same, and valid', () => {
      const { a, b } = both('Some words to begin with');
      const commands = [
        ...([1, 2, 6] as const).map(setHeading),
        setParagraph,
        toggleBlockquote,
        toggleCallout,
        toggleCodeBlock,
        change('code_block', { language: 'go', wrap: true }),
        change('callout', { kind: 'danger' }),
        insertDivider,
        insertHardBreak,
        toggleBold,
        toggleList('bullet'),
        toggleList('ordered'),
        toggleList('task'),
        toggleTask,
        indentItem,
        outdentItem,
        increaseIndent,
        decreaseIndent,
        ...([null, 'center', 'justify'] as const).map(setAlignment),
        ...([1, 2] as const).map(setLineSpacing),
        ...['Enter', 'Backspace', 'Delete'].map((key) => pressing(key)),
        splitBlock,
        joinBackward,
        deleteSelection,
      ];
      let seed = 7;
      const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
      const seen = new Set<string>();
      for (let round = 0; round < 300; round++) {
        for (const { view } of [a, b]) {
          const { doc } = view.state;
          const [from, to] = [random(doc.content.size + 1), random(doc.content.size + 1)];
          const near = random(3) ? from : to;
          const selection = TextSelection.between(doc.resolve(from), doc.resolve(near));
          view.dispatch(view.state.tr.setSelection(selection));
          commands[random(commands.length)](view.state, view.dispatch, view);
          if (random(2)) view.dispatch(view.state.tr.insertText('word '));
        }
        sync(a.ydoc, b.ydoc);
        // The first exchange can remove a block that the two edits made invalid.
        sync(a.ydoc, b.ydoc);
        const json = a.view.state.doc.toJSON();
        a.view.state.doc.descendants(({ type }) => void seen.add(type.name));
        expect(withoutBreakMarks(b.view.state.doc.toJSON())).toEqual(withoutBreakMarks(json));
        expect(validateDocument(json).ok).toBe(true);
      }
      expect(a.stops).toEqual([]);
      expect([...seen].sort()).toEqual(
        Object.keys(schema.nodes)
          .filter((n) => n !== 'doc')
          .sort(),
      );
    });
  });

  describe('content the editor does not know', () => {
    const block = () => new XmlElement('video');
    const inside = () => {
      const paragraph = new XmlElement('paragraph');
      paragraph.insert(0, [new XmlElement('video')]);
      return paragraph;
    };
    const attribute = () => {
      const paragraph = new XmlElement('paragraph');
      paragraph.setAttribute('shade', 'gray');
      return paragraph;
    };
    const format = () => {
      const paragraph = new XmlElement('paragraph');
      const text = new XmlText();
      text.applyDelta([{ insert: 'New', attributes: { glow: {} } }]);
      paragraph.insert(0, [text]);
      return paragraph;
    };
    const value = () => {
      const heading = new XmlElement<{ level: number }>('heading');
      heading.setAttribute('level', 7);
      return heading as unknown as XmlElement;
    };
    const kinds = Object.entries({ block, inside, attribute, value, format });

    it.each(kinds)('is not deleted when it is there from the start: %s', (_, make) => {
      const ydoc = createYDoc();
      getBody(ydoc).insert(0, [make()]);
      const before = getBody(ydoc).toString();
      const { view, stops, change } = open(ydoc);
      expect(stops).toEqual([false]);
      typeAtStart(view, 'x');
      press(view, 'z');
      change([createExtension({ name: 'other' })]);
      expect(getBody(ydoc).toString()).toBe(before);
      expect(view.editable).toBe(false);
    });

    it.each(kinds)('is not deleted when it arrives later: %s', (_, make) => {
      const a = open();
      typeAtStart(a.view, 'Known');
      const newer = createYDoc();
      sync(a.ydoc, newer);
      getBody(newer).push([make()]);
      sync(a.ydoc, newer);

      expect(a.stops).toEqual([true]);
      expect(paragraphs(a.view)).toEqual(['Known']);
      expect(a.view.editable).toBe(false);
      typeAtStart(a.view, 'x');
      a.view.dispatch(a.view.state.tr.delete(0, a.view.state.doc.content.size));
      // Nothing is shown that would never be saved.
      expect(paragraphs(a.view)).toEqual(['Known']);
      sync(a.ydoc, newer);
      expect(getBody(a.ydoc).toString()).toBe(getBody(newer).toString());
      expect(getBody(newer).length).toBe(2);
      expect(getBody(newer).toString()).toContain('Known');
    });

    it('is not deleted when a known block or text changes into it', () => {
      const a = open();
      typeAtStart(a.view, 'Known');
      const newer = createYDoc();
      sync(a.ydoc, newer);
      const paragraph = getBody(newer).get(0) as XmlElement;
      (paragraph.get(0) as XmlText).format(0, 2, { glow: {} });
      sync(a.ydoc, newer);
      expect(a.stops).toEqual([true]);
      expect(paragraph.toString()).toContain('glow');

      const b = open();
      typeAtStart(b.view, 'Known');
      const other = createYDoc();
      sync(b.ydoc, other);
      (getBody(other).get(0) as XmlElement).setAttribute('shade', 'gray');
      sync(b.ydoc, other);
      expect(b.stops).toEqual([true]);
      expect(getBody(b.ydoc).toString()).toContain('shade');
    });

    it('works again once an extension that knows it is there', () => {
      const ydoc = createYDoc();
      const paragraph = new XmlElement('paragraph');
      const text = new XmlText();
      text.applyDelta([{ insert: 'Shiny', attributes: { star: {} } }]);
      paragraph.insert(0, [text]);
      getBody(ydoc).insert(0, [paragraph]);
      const { view, change, stops } = open(ydoc);
      expect(stops).toEqual([false]);
      change([star]);
      expect(view.dom.querySelector('b')?.textContent).toBe('Shiny');
      expect(view.editable).toBe(true);
    });

    it('covers everything the schema has: nothing known stops the editor', () => {
      expect(schema.marks['bold']).toBeDefined();
      const a = open(createYDoc(), DEFAULT_EXTENSIONS);
      const b = open(createYDoc(), DEFAULT_EXTENSIONS);
      typeAtStart(a.view, 'Hello');
      const { tr } = a.view.state;
      for (const mark of Object.values(schema.marks)) {
        const attrs = mark.name === 'link' ? { href: 'https://a.example' } : null;
        tr.addMark(1, 6, mark.create(attrs));
      }
      a.view.dispatch(tr);
      sync(a.ydoc, b.ydoc);
      expect(b.stops).toEqual([]);
      expect(b.view.state.doc.firstChild?.firstChild?.marks.length).toBe(13);
    });
  });
});
