import {
  changeSetup,
  createExtension,
  createSetup,
  history,
  type EditorExtension,
} from '@inkframe-ui/editor/core';
import { validateDocument } from '@inkframe-ui/model';
import { createYDoc, getBody, type YDoc } from '@inkframe-ui/model/ydoc';
import { toggleMark } from 'prosemirror-commands';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { redo, undo } from 'y-prosemirror';
import { applyUpdate, encodeStateAsUpdate, encodeStateVector } from 'yjs';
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

describe('collaboration', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  function open(ydoc = createYDoc(), extensions: readonly EditorExtension[] = [history]) {
    const binding = collaboration(ydoc);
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
    return { ydoc, view, change };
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
});
