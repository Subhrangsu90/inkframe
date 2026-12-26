import {
  createSetup,
  DEFAULT_EXTENSIONS,
  hasOnlyCode,
  insertHardBreak,
  setHeading,
  setLink,
  slashQuery,
  toggleBold,
  toggleCodeBlock,
} from '@nib0-ui/editor/core';
import { CODE_LANGUAGES, schema } from '@nib0-ui/model';
import { DOMParser, type Node } from 'prosemirror-model';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { findTokens } from './highlighter';

const code = (text: string, attrs: object = {}) =>
  schema.node('code_block', attrs, text ? schema.text(text) : undefined);
const p = (text = '') => schema.node('paragraph', null, text ? schema.text(text) : undefined);

describe('code blocks', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  /** Opens blocks. A `|` is the cursor, and two are the ends of the selection. */
  function open(...blocks: Node[]) {
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const doc = schema.node('doc', null, blocks);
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
  /** Each block as its first letters and its text, with the cursor or the selection. */
  const shown = (view: EditorView) => {
    const { selection, tr } = view.state;
    if (!selection.empty) tr.insertText('|', selection.to);
    const { doc } = tr.insertText('|', selection.from, selection.from);
    return doc.children.map((node) => `${node.type.name.slice(0, 4)}:${node.textContent}`);
  };
  const type = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      if (!view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert))) {
        view.dispatch(insert());
      }
    }
  };
  const press = (view: EditorView, key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, ...more });
    const handled = view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
    view.state.doc.check();
    return handled;
  };
  const after = (view: EditorView, key: string, more?: KeyboardEventInit) => {
    press(view, key, more);
    return shown(view);
  };
  const run = (command: Command, ...blocks: Node[]) => {
    const view = open(...blocks);
    const before = view.state.doc;
    const applies = command(view.state, undefined, view);
    expect(view.state.doc).toBe(before);
    expect(command(view.state, view.dispatch, view)).toBe(applies);
    view.state.doc.check();
    return applies && shown(view);
  };

  describe('starting one', () => {
    it.each([
      ['```ts ', 'typescript'],
      ['``` ', null],
      ['```cobol ', null],
      ['```C++ ', 'cpp'],
    ])('typing "%s" chooses the language %s', (text, language) => {
      const view = open(p('|'));
      type(view, text);
      expect(shown(view)).toEqual(['code:|']);
      expect(view.state.doc.firstChild?.attrs['language']).toBe(language);
    });

    it('Enter after the signs does the same, and other text stays as it is', () => {
      const view = open(p('```py|'));
      expect(after(view, 'Enter')).toEqual(['code:|']);
      expect(view.state.doc.firstChild?.attrs['language']).toBe('python');
      expect(after(open(p('a ```|')), 'Enter')).toEqual(['para:a ```', 'para:|']);
      expect(after(open(p('```py|x')), 'Enter')).toEqual(['para:```py', 'para:|x']);
    });

    it('Backspace right after takes it back', () => {
      const view = open(p('|'));
      type(view, '```js ');
      expect(after(view, 'Backspace')).toEqual(['para:```js |']);
    });

    it('the button makes one block of several paragraphs, and normal text of code', () => {
      expect(run(toggleCodeBlock, p('a|b'))).toEqual(['code:a|b']);
      expect(run(toggleCodeBlock, p('x'), p('a|b'), p(), p('c|d'), p('y'))).toEqual([
        'para:x',
        'code:|ab\n\ncd|',
        'para:y',
      ]);
      expect(run(toggleCodeBlock, code('a|\n b'))).toEqual(['para:a|\n b']);
      const { doc } = open(code('a\nb|')).state;
      expect(doc.firstChild?.textContent).toBe('a\nb');
    });

    it('formats are left out, and line breaks stay', () => {
      const line = schema.node('paragraph', null, [
        schema.text('a', [schema.mark('bold')]),
        schema.node('hard_break'),
        schema.text('b|'),
      ]);
      const view = open(line);
      toggleCodeBlock(view.state, view.dispatch, view);
      expect(view.state.doc.firstChild?.eq(code('a\nb'))).toBe(true);
      toggleCodeBlock(view.state, view.dispatch, view);
      const names = view.state.doc.firstChild?.children.map((node) => node.type.name);
      expect(names).toEqual(['text', 'hard_break', 'text']);
    });

    it('several items of a list stay a list', () => {
      const items = ['a|', 'b|'].map((text) => schema.node('list_item', null, p(text)));
      expect(run(toggleCodeBlock, schema.node('list', null, items))).toBe(false);
    });
  });

  describe('keys', () => {
    it('Enter keeps the space at the start of the line', () => {
      expect(after(open(code('if (a) {\n  b();|\n}')), 'Enter')).toEqual([
        'code:if (a) {\n  b();\n  |\n}',
      ]);
      expect(after(open(code('  a|b|')), 'Enter')).toEqual(['code:  a\n  |']);
      expect(after(open(code(' | a')), 'Enter')).toEqual(['code: \n | a']);
      expect(after(open(code('a|')), 'Enter', { shiftKey: true })).toEqual(['code:a\n|']);
    });

    it('a third Enter at the end leaves the block, and one in the middle does not', () => {
      const view = open(code('  a|'));
      press(view, 'Enter');
      press(view, 'Enter');
      expect(shown(view)).toEqual(['code:  a\n  \n  |']);
      expect(after(view, 'Enter')).toEqual(['code:  a', 'para:|']);
      expect(after(open(code('a\n\n|\nb')), 'Enter')).toEqual(['code:a\n\n\n|\nb']);
    });

    it('Ctrl+Enter leaves the block, also in a task', () => {
      expect(after(open(code('a|b')), 'Enter', { ctrlKey: true })).toEqual(['code:ab', 'para:|']);
      const task = schema.node('list_item', { checked: false }, code('a|'));
      const view = open(schema.node('list', { kind: 'task' }, task));
      press(view, 'Enter', { ctrlKey: true });
      const item = view.state.doc.firstChild!.firstChild!;
      expect(item.attrs['checked']).toBe(false);
      expect(item.children.map(({ type }) => type.name)).toEqual(['code_block', 'paragraph']);
    });

    it('Enter, Tab and Backspace in an item of a list belong to the code', () => {
      const inList = (text: string) =>
        open(
          schema.node('list', null, [
            schema.node('list_item', null, p('a')),
            schema.node('list_item', null, code(text)),
          ]),
        );
      const item = (view: EditorView) => view.state.doc.firstChild!.lastChild!;
      const enter = inList('b|');
      press(enter, 'Enter');
      press(enter, 'Tab');
      expect(item(enter).textContent).toBe('b\n  ');
      const back = inList('|b');
      press(back, 'Backspace');
      expect(back.state.doc.firstChild!.childCount).toBe(2);
      expect(item(back).firstChild?.type.name).toBe('paragraph');
    });

    it('Backspace at the start makes it normal text and joins nothing', () => {
      expect(after(open(p('a'), code('|b')), 'Backspace')).toEqual(['para:a', 'para:|b']);
      expect(after(open(p('a'), code('|')), 'Backspace')).toEqual(['para:a', 'para:|']);
      const view = open(code('b|'));
      expect(press(view, 'Backspace')).toBe(false);
    });

    it('Tab adds space at the cursor, and moves all selected lines', () => {
      expect(after(open(code('a|b')), 'Tab')).toEqual(['code:a  |b']);
      expect(after(open(code('\ta\n|b')), 'Tab')).toEqual(['code:\ta\n\t|b']);
      const view = open(code('x\na|\n\nb|\ny'));
      expect(after(view, 'Tab')).toEqual(['code:x\n  a|\n\n  b|\ny']);
      expect(after(view, 'Tab', { shiftKey: true })).toEqual(['code:x\na|\n\nb|\ny']);
      expect(press(view, 'Tab', { shiftKey: true })).toBe(true);
      // The line after the selection has no selected letter.
      expect(after(open(code('|a\n|b')), 'Tab')).toEqual(['code:  |a\n|b']);
      expect(after(open(code('   a|')), 'Tab', { shiftKey: true })).toEqual(['code: a|']);
      expect(after(open(code('\ta|')), 'Tab', { shiftKey: true })).toEqual(['code:a|']);
    });

    it('Esc and then Shift+Tab leaves the editor', () => {
      const view = open(code('a|'));
      press(view, 'Escape');
      expect(press(view, 'Tab', { shiftKey: true })).toBe(false);
      expect(press(view, 'Tab', { shiftKey: true })).toBe(true);
    });

    it('an arrow key goes on after code at the end, and before code at the start', () => {
      expect(after(open(code('a|')), 'ArrowDown')).toEqual(['code:a', 'para:|']);
      expect(after(open(code('|a')), 'ArrowUp')).toEqual(['para:|', 'code:a']);
      expect(press(open(code('a|'), p()), 'ArrowDown')).toBe(false);
      expect(press(open(p(), code('|a')), 'ArrowUp')).toBe(false);
      expect(press(open(code('a|b')), 'ArrowDown')).toBe(false);
      expect(press(open(code('a|b')), 'ArrowUp')).toBe(false);
    });
  });

  it('has no formats, links, line break nodes, Markdown or slash menu in it', () => {
    const view = open(code('a|b|'));
    expect(hasOnlyCode(view.state)).toBe(true);
    for (const command of [toggleBold, setLink('https://a.example'), insertHardBreak]) {
      expect(command(view.state)).toBe(false);
    }
    const typed = open(code('|'));
    type(typed, '# *a* `b` - /');
    expect(shown(typed)).toEqual(['code:# *a* `b` - /|']);
    expect(slashQuery(typed.state)).toBeNull();
    expect(hasOnlyCode(open(p('a|'), code('b|')).state)).toBe(false);
    expect(run(setHeading(2), code('a|'))).toEqual(['head:a|']);
  });

  it('is read from a web page with its language and every space', () => {
    const box = document.createElement('div');
    box.innerHTML =
      '<p>a</p><pre><code class="hljs language-ts"><span>if (a)\n\n    b</span>()</code></pre>';
    const doc = DOMParser.fromSchema(schema).parse(box);
    expect(doc.lastChild?.eq(code('if (a)\n\n    b()', { language: 'typescript' }))).toBe(true);
  });

  describe('how it looks', () => {
    const parts = (view: EditorView) => {
      const dom = view.dom.querySelector<HTMLElement>('.nib-code')!;
      const button = (label: string) =>
        dom.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
      return {
        dom,
        button,
        language: dom.querySelector('select')!,
        lines: () => [...dom.querySelectorAll('.nib-code-lines > div')].map((l) => l.textContent),
        attrs: () => view.state.doc.firstChild!.attrs,
      };
    };

    it('changes its language and settings, and keeps the same element', () => {
      const view = open(code('a\nbc|'));
      const { dom, button, language, lines, attrs } = parts(view);
      expect([...language.options].map(({ text }) => text)).toEqual([
        'Plain text',
        ...CODE_LANGUAGES.map(({ label }) => label),
      ]);
      language.value = 'go';
      language.dispatchEvent(new Event('change'));
      expect(attrs()['language']).toBe('go');
      expect(dom.querySelector('.nib-code-name')?.textContent).toBe('Go');

      expect(lines()).toEqual(['', '']);
      expect(button('Line numbers').getAttribute('aria-pressed')).toBe('true');
      button('Wrap long lines').click();
      expect(attrs()['wrap']).toBe(true);
      expect(lines()).toEqual(['a', 'bc']);
      press(view, 'Enter');
      expect(lines()).toEqual(['a', 'bc', '']);
      button('Line numbers').click();
      expect(attrs()['line_numbers']).toBe(false);
      expect(lines()).toEqual([]);
      expect(button('Line numbers').getAttribute('aria-pressed')).toBe('false');
      expect(parts(view).dom).toBe(dom);
      expect(shown(view)).toEqual(['code:a\nbc\n|']);
    });

    it('changes nothing in a document that can only be read', () => {
      const view = open(code('a'));
      view.setProps({ editable: () => false });
      const { button, language, attrs } = parts(view);
      button('Line numbers').click();
      language.value = 'go';
      language.dispatchEvent(new Event('change'));
      expect(attrs()).toEqual(code('').attrs);
    });

    it('copies the text without the numbers, and says when that fails', async () => {
      const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      try {
        const { dom, button } = parts(open(code('a\n  b')));
        const status = dom.querySelector('[role="status"]')!;
        button('Copy code').click();
        await vi.waitFor(() => expect(status.textContent).toBe('Copied'));
        expect(writeText).toHaveBeenCalledWith('a\n  b');
        writeText.mockRejectedValueOnce(new Error('refused'));
        button('Copy code').click();
        await vi.waitFor(() => expect(status.textContent).toContain('Not copied'));
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('colors', () => {
    // jsdom has no highlights. The browser's are a map of sets too.
    const highlights = new Map<string, Set<StaticRange>>();
    beforeEach(() => {
      vi.stubGlobal('CSS', { highlights });
      vi.stubGlobal('Highlight', Set);
    });
    afterEach(() => {
      views.splice(0).forEach((view) => view.destroy());
      const left = [...highlights.values()].reduce((sum, ranges) => sum + ranges.size, 0);
      highlights.clear();
      vi.unstubAllGlobals();
      expect(left).toBe(0);
    });
    /** What the browser would color, in the order of the text. */
    const colored = (view: EditorView) =>
      [...highlights]
        .flatMap(([name, ranges]) => [...ranges].map((range) => ({ name, range })))
        .filter(({ range }) => view.dom.contains(range.startContainer))
        .sort(({ range: a }, { range: b }) =>
          a.startContainer === b.startContainer
            ? a.startOffset - b.startOffset
            : a.startContainer.compareDocumentPosition(b.startContainer) &
                a.startContainer.DOCUMENT_POSITION_FOLLOWING
              ? -1
              : 1,
        )
        .map(({ name, range: { startContainer, startOffset, endOffset } }) => {
          return `${name.slice(10)}:${startContainer.textContent!.slice(startOffset, endOffset)}`;
        });
    /** The first time, the languages are still loading. */
    const soon = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
    const TS = { language: 'typescript' };
    const FIRST = ['keyword:const', 'name:1', 'comment:// x'];

    it('finds the four kinds, with their exact places', () => {
      const text = 'const a = sum(1, "x < &"); // é\n`b ${c(2)}`';
      const tokens = findTokens(text, 'typescript');
      expect(tokens.map(({ from, to, kind }) => `${kind}:${text.slice(from, to)}`)).toEqual([
        'keyword:const',
        'name:sum',
        'name:1',
        'string:"x < &"',
        'comment:// é',
        'string:`b ',
        'name:2',
        'string:`',
      ]);
    });

    it.each(CODE_LANGUAGES)('knows $label', ({ name }) => {
      const text = '<a href="b">1</a> /* c */ # d\nif "e": 2; select "f" { g: 3 } true';
      const tokens = findTokens(text, name);
      expect(tokens.length).toBeGreaterThan(0);
      let end = 0;
      for (const { from, to } of tokens) {
        expect(from).toBeGreaterThanOrEqual(end);
        expect(to).toBeGreaterThan(from);
        end = to;
      }
      expect(end).toBeLessThanOrEqual(text.length);
    });

    it('follow the text, the language and the place of the block', async () => {
      const view = open(p('|'), code('const a = 1; // x', TS));
      await soon(() => expect(colored(view)).toEqual(FIRST));
      type(view, 'above');
      expect(colored(view)).toEqual(FIRST);
      const at = view.state.doc.firstChild!.nodeSize;
      view.dispatch(view.state.tr.insertText('let b; ', at + 1));
      expect(colored(view)).toEqual(['keyword:let', ...FIRST]);
      view.dispatch(view.state.tr.setNodeAttribute(at, 'language', null));
      expect(colored(view)).toEqual([]);
      view.dispatch(view.state.tr.setNodeAttribute(at, 'language', 'typescript'));
      expect(colored(view)).toEqual(['keyword:let', ...FIRST]);
      // As y-prosemirror does with a change from someone else.
      const { doc, tr } = view.state;
      view.dispatch(tr.replaceWith(0, doc.content.size, doc.content));
      expect(colored(view)).toEqual(['keyword:let', ...FIRST]);
    });

    it('go away when code becomes normal text', async () => {
      const view = open(code('const a = 1; // x|', TS));
      await soon(() => expect(colored(view)).toEqual(FIRST));
      toggleCodeBlock(view.state, view.dispatch, view);
      expect(colored(view)).toEqual([]);
    });

    it('of long code move with the text, and are new after a pause', async () => {
      const long = open(code(`${'a;\n'.repeat(600)}const b = 1; // x`, TS));
      await soon(() => expect(colored(long)).toEqual(FIRST));
      long.dispatch(long.state.tr.insertText('let c;', 1));
      expect(colored(long)).toEqual(FIRST);
      const size = long.state.doc.firstChild!.content.size;
      // Inside a word and over the end of one, before there are new colors.
      long.dispatch(long.state.tr.insertText('!', size - 14));
      expect(colored(long)).toEqual(['keyword:co!nst', 'name:1', 'comment:// x']);
      long.dispatch(long.state.tr.delete(size - 14, size - 13));
      expect(colored(long)).toEqual(FIRST);
      await soon(() => expect(colored(long)).toEqual(['keyword:let', ...FIRST]));
    });

    it('add nothing to the page, and come back when the browser drew the text again', async () => {
      const view = open(code('const a = 1; // x', TS));
      await soon(() => expect(colored(view)).toEqual(FIRST));
      const element = view.dom.querySelector('code')!;
      expect(element.childNodes).toHaveLength(1);
      const text = element.firstChild as Text;
      text.splitText(8);
      text.replaceWith(document.createTextNode(text.data));
      await soon(() => expect(colored(view)).toEqual(FIRST));
      expect(element.childNodes).toHaveLength(1);
      expect(view.state.doc.textContent).toBe('const a = 1; // x');
    });

    it('are only where the screen is, and everywhere on paper', async () => {
      vi.useFakeTimers();
      // Lines of 20 pixels, and a screen of 100. jsdom has no layout.
      vi.stubGlobal('innerHeight', 100);
      let scrolled = 0;
      const height = 100 * 20;
      const rect = (top: number, tall: number) => new DOMRect(0, top - scrolled, 9, tall);
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() =>
        rect(0, height),
      );
      Range.prototype.getBoundingClientRect = function () {
        const above = this.startContainer.textContent!.slice(0, this.startOffset);
        return rect((above.split('\n').length - 1) * 20, 20);
      };
      try {
        const lines = Array.from({ length: 100 }, (_, i) => `${i}`).join('\n');
        const view = open(code(lines, TS));
        const numbers = () => colored(view).map((one) => Number(one.slice(5)));
        await soon(() => expect(numbers()).toHaveLength(9));
        scrolled = 1000;
        document.body.dispatchEvent(new Event('scroll'));
        vi.runAllTimers();
        expect([numbers()[0], numbers().at(-1)]).toEqual([44, 58]);
        view.dispatch(view.state.tr.insertText(' ', 1));
        expect([numbers()[0], numbers().at(-1)]).toEqual([44, 58]);
        window.dispatchEvent(new Event('beforeprint'));
        expect(numbers()).toHaveLength(100);
        scrolled = 5000;
        window.dispatchEvent(new Event('afterprint'));
        vi.runAllTimers();
        expect(numbers()).toEqual([]);
      } finally {
        delete (Range.prototype as Partial<Range>).getBoundingClientRect;
        vi.restoreAllMocks();
      }
    });

    it('are left out of very long code', async () => {
      const view = open(code('1;'.repeat(26_000), TS), code('1', TS));
      await soon(() => expect(colored(view)).toEqual(['name:1']));
    });
  });
});
