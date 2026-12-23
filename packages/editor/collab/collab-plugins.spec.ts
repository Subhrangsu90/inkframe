import { schema, validateDocument } from '@inkframe-ui/model';
import { createYDoc, getBody, type YDoc } from '@inkframe-ui/model/ydoc';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { redo, undo } from 'y-prosemirror';
import { applyUpdate, encodeStateAsUpdate, encodeStateVector } from 'yjs';
import { createCollabPlugins } from './collab-plugins';

/** Swaps what each side is missing, as the server will after a reconnect. */
function sync(a: YDoc, b: YDoc): void {
  const forB = encodeStateAsUpdate(a, encodeStateVector(b));
  const forA = encodeStateAsUpdate(b, encodeStateVector(a));
  applyUpdate(b, forB, 'remote');
  applyUpdate(a, forA, 'remote');
}

describe('createCollabPlugins', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  function open(ydoc = createYDoc()) {
    const view = new EditorView(document.createElement('div'), {
      state: EditorState.create({ schema, plugins: createCollabPlugins(ydoc) }),
    });
    cleanups.push(() => {
      view.destroy();
      ydoc.destroy();
    });
    return { ydoc, view };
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
});
