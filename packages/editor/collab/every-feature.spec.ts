import {
  createSetup,
  DEFAULT_EXTENSIONS,
  images,
  type EditorExtension,
  type ImageStore,
} from '@nib0-ui/editor/core';
import { schema, validateDocument } from '@nib0-ui/model';
import { createYDoc, type YDoc } from '@nib0-ui/model/ydoc';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { undo } from 'y-prosemirror';
import { applyUpdate, encodeStateAsUpdate, encodeStateVector } from 'yjs';
import { collaboration } from '@nib0-ui/editor/collab';

/** Never answers: this is about the text, not about files. */
const never = () => new Promise<never>(() => undefined);
const store: ImageStore = {
  types: ['image/png'],
  maxBytes: 1,
  url: (id) => `/files/${id}`,
  isReady: never,
  upload: never,
  copy: never,
  link: never,
};

const extensions: readonly EditorExtension[] = [...DEFAULT_EXTENSIONS, images(store)];

/**
 * Everything a person can press: each shortcut, button, choice and block of the slash
 * menu. Taken from the extensions, so a new feature is tested here without being added.
 */
const commands = new Map<string, Command>(
  extensions.flatMap(({ name, shortcuts = {}, toolbar = [], slashItems = [] }) => [
    ...Object.entries(shortcuts).map(([key, command]) => [`${name}: ${key}`, command] as const),
    ...toolbar.flatMap((item): (readonly [string, Command])[] => {
      if ('options' in item) {
        return item.options.map((one) => [`${item.name}: ${one.name}`, one.command] as const);
      }
      if ('choices' in item) return [[`${item.name}: 24`, item.setValue(24)]];
      return [[`${item.name} button`, item.command]];
    }),
    ...slashItems.map((item) => [`/${item.name}`, item.command] as const),
  ]),
);

const node = schema.node.bind(schema);
const p = (text: string) => node('paragraph', null, [schema.text(text)]);

/** The word stands once in each kind of block that holds text. */
const places = {
  paragraph: p('a word here'),
  'paragraph with formats': node('paragraph', { align: 'right', indent: 36, line_spacing: 2 }, [
    schema.text('a word here', [
      schema.mark('bold'),
      schema.mark('text_color', { color: 'red' }),
      schema.mark('highlight', { color: 'yellow' }),
      schema.mark('font_size', { size: 24 }),
    ]),
  ]),
  heading: node('heading', { level: 2 }, [schema.text('a word here')]),
  quote: node('blockquote', null, [p('a word here')]),
  callout: node('callout', null, [p('a word here')]),
  list: node('list', { kind: 'bullet' }, [
    node('list_item', null, [p('first')]),
    node('list_item', null, [p('a word here')]),
  ]),
  tasks: node('list', { kind: 'task' }, [node('list_item', null, [p('a word here')])]),
  code: node('code_block', null, [schema.text('a word here')]),
  table: node('table', null, [
    node('table_row', null, [
      node('table_cell', null, [p('a word here')]),
      node('table_cell', null, [p('beside')]),
    ]),
    node('table_row', null, [
      node('table_cell', null, [p('below')]),
      node('table_cell', null, [p('last')]),
    ]),
  ]),
};

/**
 * Yjs can't rename or move a block, so these make a new one, without what someone else
 * types in it at that moment (decisions 0013 and 0014). Nothing else may lose text.
 */
const REPLACES_THE_BLOCK =
  /^(heading: Mod|style:|(list|code_block): (Mod-Shift|(Mod-)?Backspace)|\/(heading|blockquote|code-block|callout|\w+-list)|(blockquote|code-block|callout|\w+-list) button)/;
/** The same for moving an item of a list. The indent of any other block changes in place. */
const MOVES_AN_ITEM = /^(indent:|(in|de)crease-indent button)/;

/** Need more than text in a block. Tested in `collaboration.spec.ts` and in the browser. */
const TESTED_ELSEWHERE =
  /^(history:|undo|redo|search|link|images?|\/image|table:|cell-color: none|heading: Backspace|code_block: Arrow)/;

/** Swaps what each side is missing, as the server does after a reconnect. */
const sync = (a: YDoc, b: YDoc) => {
  // The first exchange can remove a block that the two edits made invalid.
  for (let i = 0; i < 2; i++) {
    const forB = encodeStateAsUpdate(a, encodeStateVector(b));
    const forA = encodeStateAsUpdate(b, encodeStateVector(a));
    applyUpdate(b, forB, 'remote');
    applyUpdate(a, forA, 'remote');
  }
};

/** Yjs keeps formats for text only. A line break's own format can't be seen. */
const contentOf = ({ state }: EditorView): unknown =>
  JSON.parse(JSON.stringify(state.doc.toJSON()), (_key, value) =>
    value?.type === 'hard_break' ? { type: 'hard_break' } : value,
  );

describe('every feature, with two people', () => {
  const cleanups: (() => void)[] = [];
  const cleanUp = () => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  afterEach(cleanUp);

  const open = () => {
    const ydoc = createYDoc();
    const stops: boolean[] = [];
    const binding = collaboration(ydoc, { onUnknownContent: (shown) => stops.push(shown) });
    const setup = createSetup([...extensions, binding]);
    const view = new EditorView(document.createElement('div'), {
      state: EditorState.create({ schema: setup.schema, plugins: [...setup.plugins] }),
    });
    cleanups.push(() => {
      view.destroy();
      ydoc.destroy();
    });
    return { ydoc, view, stops };
  };
  const select = (view: EditorView, from: number, to = from) =>
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
  const positionOf = ({ state }: EditorView, word: string) => {
    let found = -1;
    state.doc.descendants((one, pos) => {
      if (one.isText && one.text!.includes(word)) found = pos + one.text!.indexOf(word);
    });
    return found;
  };

  const tried = new Set<string>();

  it.each(Object.entries(places))(
    'works in a %s',
    (_place, block) => {
      const lost = new Set<string>();
      const inList = block.type.name === 'list';
      for (const [name, command] of commands) {
        for (const [where, from, to] of [
          ['at the start', -2, -2],
          ['in a word', 2, 2],
          ['with a word selected', 0, 4],
          ['at the end', 9, 9],
        ] as const) {
          const [a, b] = [open(), open()];
          // The other person's, so that undo has only the command to take back.
          const { doc, tr } = b.view.state;
          b.view.dispatch(tr.replaceWith(0, doc.content.size, [p('before'), block, p('after')]));
          sync(a.ydoc, b.ydoc);
          const word = positionOf(a.view, 'word');
          select(a.view, word + from, word + to);
          select(b.view, word + 7);

          const { state } = a.view;
          command(state, a.view.dispatch, a.view);
          if (!a.view.state.doc.eq(state.doc)) {
            tried.add(name);
            const what = `${name} ${where}`;
            b.view.dispatch(b.view.state.tr.insertText('X'));
            const onlyTheirs = JSON.stringify(contentOf(b.view));
            sync(a.ydoc, b.ydoc);
            expect(contentOf(a.view), what).toEqual(contentOf(b.view));
            expect(validateDocument(a.view.state.doc.toJSON()).ok, what).toBe(true);
            const isLost = a.view.state.doc.textContent.split('X').length !== 2;
            if (isLost) lost.add(name);

            // Undo takes back this person's change only.
            undo(a.view.state);
            sync(a.ydoc, b.ydoc);
            expect(contentOf(a.view), `undo of ${what}`).toEqual(contentOf(b.view));
            if (!isLost && JSON.stringify(contentOf(a.view)) !== onlyTheirs)
              lost.add(`undo of ${name}`);
            expect(validateDocument(a.view.state.doc.toJSON()).ok, `undo of ${what}`).toBe(true);
            expect([...a.stops, ...b.stops], what).toEqual([]);
          }
          cleanUp();
        }
      }
      expect(
        [...lost].filter(
          (name) => !REPLACES_THE_BLOCK.test(name) && !(inList && MOVES_AN_ITEM.test(name)),
        ),
      ).toEqual([]);
    },
    30_000,
  );

  it('leaves out only what has a test of its own', () => {
    const left = [...commands.keys()].filter((name) => !tried.has(name));
    expect(left.filter((name) => !TESTED_ELSEWHERE.test(name))).toEqual([]);
  });
});
