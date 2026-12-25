import { schema as documentSchema } from '@inkframe-ui/model';
import { toggleMark } from 'prosemirror-commands';
import { InputRule } from 'prosemirror-inputrules';
import { EditorState, Plugin, PluginKey, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { createExtension, type EditorExtension } from './extension';
import { history } from './extensions/history/history';
import { changeSetup, createSetup } from './setup';

const toggleStar: Command = (state, dispatch) =>
  toggleMark(state.schema.marks['star'])(state, dispatch);

const star = createExtension({
  name: 'star',
  marks: { star: { toDOM: () => ['b', 0] } },
  shortcuts: { 'Mod-b': toggleStar },
});
const box = createExtension({
  name: 'box',
  nodes: { box: { group: 'block', content: 'block+', toDOM: () => ['section', 0] } },
});

describe('createSetup', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  function open(extensions: readonly EditorExtension[]) {
    const setup = createSetup(extensions);
    const state = EditorState.create({ schema: setup.schema, plugins: [...setup.plugins] });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    return { setup, view };
  }
  const press = (view: EditorView, key: string, ctrlKey = false) => {
    const event = new KeyboardEvent('keydown', { key, ctrlKey, cancelable: true });
    return view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
  };
  /** Types as a browser would, so input rules run. */
  const type = (view: EditorView, text: string) => {
    for (const letter of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(letter, from, to);
      const handled = view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert));
      if (!handled) view.dispatch(insert());
    }
  };

  it('uses the shared schema itself when nothing is added to it', () => {
    expect(createSetup([]).schema).toBe(documentSchema);
    expect(createSetup([history]).schema).toBe(documentSchema);
  });

  it('adds to the shared schema and keeps a paragraph as the default block', () => {
    const { schema } = createSetup([box, star]);
    expect(Object.keys(schema.nodes)).toEqual([...Object.keys(documentSchema.nodes), 'box']);
    expect(schema.marks['star']).toBeDefined();
    expect(schema.topNodeType.createAndFill()?.firstChild?.type.name).toBe('paragraph');
  });

  it("refuses to change the shared schema's own content, and two extensions with one name", () => {
    const paragraph = createExtension({ name: 'mine', nodes: { paragraph: {} } });
    expect(() => createSetup([paragraph])).toThrow('"paragraph", which already exists');
    expect(() => createSetup([star, { ...star }])).toThrow('named "star"');
  });

  it('asks extensions with the same key in order, until one handles it', () => {
    const asked: string[] = [];
    const tab = (name: string, handles: boolean) =>
      createExtension({
        name,
        shortcuts: {
          Tab: () => {
            asked.push(name);
            return handles;
          },
        },
      });
    const { view } = open([tab('list', false), tab('table', true), tab('last', true)]);
    expect(press(view, 'Tab')).toBe(true);
    expect(asked).toEqual(['list', 'table']);
  });

  it('lets an extension handle Enter before the plain behavior', () => {
    const enter = createExtension({ name: 'enter', shortcuts: { Enter: () => true } });
    const custom = open([enter]).view;
    press(custom, 'Enter');
    expect(custom.state.doc.childCount).toBe(1);
    const plain = open([]).view;
    press(plain, 'Enter');
    expect(plain.state.doc.childCount).toBe(2);
  });

  it('leaves out an extension that another one replaces', () => {
    const other = createExtension({ name: 'other', replaces: ['history'] });
    for (const list of [
      [history, other],
      [other, history],
    ]) {
      expect([...createSetup(list).made.keys()]).toEqual([other]);
    }
  });

  it('changes text by an input rule, and Backspace takes it back', () => {
    const arrow = createExtension({
      name: 'arrow',
      inputRules: () => [new InputRule(/->$/, '→')],
    });
    // Its own Backspace must not run before the undo.
    const greedy = createExtension({ name: 'greedy', shortcuts: { Backspace: () => true } });
    const { view } = open([greedy, arrow]);
    type(view, 'a->');
    expect(view.state.doc.textContent).toBe('a→');
    press(view, 'Backspace');
    expect(view.state.doc.textContent).toBe('a->');
  });

  it('draws a node with the first extension that draws it', () => {
    const drawn = (tag: string) =>
      createExtension({
        name: tag,
        nodeViews: {
          paragraph: () => {
            const dom = document.createElement(tag);
            return { dom, contentDOM: dom };
          },
        },
      });
    const { view } = open([drawn('article'), drawn('aside')]);
    expect(view.dom.firstElementChild?.tagName).toBe('ARTICLE');
  });

  it('gives each editor its own plugins', () => {
    const a = open([history]).view;
    const b = open([history]).view;
    type(a, 'a');
    type(b, 'b');
    press(a, 'z', true);
    expect(a.state.doc.textContent).toBe('');
    expect(b.state.doc.textContent).toBe('b');
  });

  it('handles the undo keys even with nothing to undo', () => {
    const { view } = open([history]);
    expect(press(view, 'z', true)).toBe(true);
    expect(press(view, 'y', true)).toBe(true);
  });

  describe('when the list changes', () => {
    const change = (
      { setup, view }: ReturnType<typeof open>,
      extensions: readonly EditorExtension[],
    ) => {
      const next = createSetup(extensions, setup);
      const state = changeSetup(view.state, next);
      if (state) view.updateState(state);
      return { next, changed: !!state };
    };

    it('keeps the state of extensions that stay', () => {
      const key = new PluginKey<number>('count');
      const counter = createExtension({
        name: 'counter',
        plugins: () => [
          new Plugin({ key, state: { init: () => 0, apply: (_, count) => count + 1 } }),
        ],
      });
      const editor = open([counter]);
      type(editor.view, 'abc');
      expect(change(editor, [counter, history]).changed).toBe(true);
      expect(key.getState(editor.view.state)).toBe(3);
    });

    it('keeps the schema when the extensions that add to it stay', () => {
      const { setup } = open([star]);
      expect(createSetup([history, star], setup).schema).toBe(setup.schema);
      expect(createSetup([star, box], setup).schema).not.toBe(setup.schema);
    });

    it('takes over the text and the cursor when the schema grows', () => {
      const editor = open([]);
      type(editor.view, 'Hello');
      const { next, changed } = change(editor, [star]);
      expect(changed).toBe(true);
      expect(editor.view.state.schema).toBe(next.schema);
      type(editor.view, '!');
      expect(editor.view.state.doc.textContent).toBe('Hello!');
      // The command finds the mark in the live schema.
      expect(press(editor.view, 'b', true)).toBe(true);
      type(editor.view, '?');
      expect(editor.view.dom.querySelector('b')?.textContent).toBe('?');
    });

    it('refuses to drop an extension the document still needs', () => {
      const editor = open([star]);
      press(editor.view, 'b', true);
      type(editor.view, 'Hello');
      const before = editor.view.state;
      expect(change(editor, []).changed).toBe(false);
      expect(editor.view.state).toBe(before);
      editor.view.dispatch(editor.view.state.tr.delete(1, 6));
      expect(change(editor, []).changed).toBe(true);
    });
  });
});
